package quiz

import "strings"

// Adaptive follow-ups (docs/adaptivna-vprasanja.md). At each slot the rules decide which
// follow-ups are eligible; a selector (AI or rules) only picks one of them.
// Follow-ups never score, so they cannot change the 0–100 result.

type SlotID string

const (
	SlotSleep SlotID = "sleep"
	SlotFinal SlotID = "final"
)

type Slot struct {
	ID    SlotID
	After string // the follow-up is shown right after this base question
}

// Slots are resolved in this order.
var Slots = []Slot{
	{ID: SlotSleep, After: "sleep_hours"},
	{ID: SlotFinal, After: "relax"},
}

type followUpDef struct {
	Question
	slot     SlotID
	eligible func(Answers) bool
	priority func(Answers) int // rules order, higher first; ties keep list order
	because  func(Answers) []string
	purpose  string // one line for the AI selector
}

func shortSleep(a Answers) bool { return has(a, "sleep_hours", "lt6", "6_7") }
func poorSleep(a Answers) bool  { return shortSleep(a) || has(a, "sleep_quality", "tired") }

func ifThen(cond bool, ids ...string) []string {
	if cond {
		return ids
	}
	return nil
}

func either(cond bool, a, b int) int {
	if cond {
		return a
	}
	return b
}

func always(Answers) bool { return true }

var followUps = []followUpDef{
	// slot: after the sleep questions
	{
		Question: Question{ID: "sleep_disruptor", Area: AreaSleep, Kind: "choice",
			Text: "Kaj te zvečer najpogosteje drži pokonci?",
			Options: []Option{
				noScore("screen", "Telefon, TV ali računalnik"),
				noScore("thoughts", "Misli in skrbi"),
				noScore("schedule", "Pozen urnik (delo, šola, trening)"),
				noScore("room", "Hrup, svetloba ali vročina v sobi"),
				noScore("none", "Nič posebnega"),
			}},
		slot:     SlotSleep,
		purpose:  "Ugotoviti glavni razlog za prekratek ali slab spanec.",
		eligible: poorSleep,
		priority: func(a Answers) int {
			return either(has(a, "sleep_hours", "lt6"), 90, either(has(a, "sleep_hours", "6_7"), 80, 70))
		},
		because: func(a Answers) []string {
			return append(ifThen(shortSleep(a), "sleep_hours"), ifThen(has(a, "sleep_quality", "tired", "sometimes"), "sleep_quality")...)
		},
	},
	{
		Question: Question{ID: "wake_up", Area: AreaSleep, Kind: "choice",
			Text: "Kako se zbudiš med tednom?",
			Options: []Option{
				noScore("snooze", "Z budilko, ki jo večkrat prestavim"),
				noScore("alarm", "Z budilko in takoj vstanem"),
				noScore("natural", "Sam/-a, brez budilke"),
			}},
		slot:     SlotSleep,
		purpose:  "Razumeti jutranji ritem pri neenakomernem spanju.",
		eligible: func(a Answers) bool { return has(a, "sleep_regularity", "no", "mostly") },
		priority: func(a Answers) int { return either(has(a, "sleep_regularity", "no"), 75, 50) },
		because:  func(Answers) []string { return []string{"sleep_regularity"} },
	},
	{
		Question: Question{ID: "naps", Area: AreaSleep, Kind: "choice",
			Text: "Ali čez dan zadremaš?",
			Options: []Option{
				noScore("no", "Ne"),
				noScore("short", "Da, do 30 minut"),
				noScore("long", "Da, dlje kot 30 minut"),
			}},
		slot:     SlotSleep,
		purpose:  "Preveriti, ali dnevni dremež vpliva na nočni spanec.",
		eligible: func(a Answers) bool { return has(a, "sleep_quality", "tired", "sometimes") },
		priority: func(a Answers) int { return either(has(a, "sleep_quality", "tired"), 65, 40) },
		because:  func(Answers) []string { return []string{"sleep_quality"} },
	},
	{
		Question: Question{ID: "sleep_helper", Area: AreaSleep, Kind: "choice",
			Text: "Kaj ti najbolj pomaga, da dobro spiš?",
			Options: []Option{
				noScore("routine", "Stalna večerna rutina"),
				noScore("movement", "Gibanje čez dan"),
				noScore("calm", "Miren večer brez zaslonov"),
				noScore("unsure", "Ne vem točno"),
			}},
		slot:     SlotSleep,
		purpose:  "Spoznati dobre navade, ki jih je vredno ohraniti.",
		eligible: always, // keeps the slot from ever being empty
		priority: func(Answers) int { return 1 },
		because:  func(a Answers) []string { return ifThen(has(a, "sleep_quality", "rested"), "sleep_quality") },
	},

	// slot: at the end, sees every answer
	{
		Question: Question{ID: "training_time", Area: AreaTraining, Kind: "choice",
			Text: "Kdaj čez dan najpogosteje treniraš?",
			Options: []Option{
				noScore("morning", "Zjutraj ali dopoldne"),
				noScore("afternoon", "Popoldne"),
				noScore("evening", "Zvečer, do 20. ure"),
				noScore("late", "Pozno zvečer, po 20. uri"),
			}},
		slot:     SlotFinal,
		purpose:  "Preveriti, ali pozni treningi krajšajo spanec.",
		eligible: func(a Answers) bool { return trainsRegularly(a) && poorSleep(a) },
		priority: func(a Answers) int { return either(has(a, "training_intensity", "hard"), 88, 72) },
		because: func(a Answers) []string {
			if shortSleep(a) {
				return []string{"training_days", "sleep_hours"}
			}
			return []string{"training_days", "sleep_quality"}
		},
	},
	{
		Question: Question{ID: "stress_source", Area: AreaStress, Kind: "choice",
			Text: "Kaj ti trenutno vzame največ energije?",
			Options: []Option{
				noScore("work", "Delo ali šola"),
				noScore("home", "Obveznosti doma in v družini"),
				noScore("sport", "Treningi in tekmovanja"),
				noScore("mixed", "Vse po malem"),
			}},
		slot:     SlotFinal,
		purpose:  "Razumeti glavni vir obremenitve pri visokem stresu.",
		eligible: func(a Answers) bool { return has(a, "stress_level", "high", "very") },
		priority: func(a Answers) int {
			return either(has(a, "stress_level", "very"), 90, 75) + either(has(a, "relax", "rarely"), 8, 0)
		},
		because: func(a Answers) []string {
			return append([]string{"stress_level"}, ifThen(has(a, "relax", "rarely"), "relax")...)
		},
	},
	{
		Question: Question{ID: "after_training", Area: AreaTraining, Kind: "choice",
			Text: "Kaj najpogosteje narediš po napornem treningu?",
			Options: []Option{
				noScore("cooldown", "Raztezanje ali lahko ohlajanje"),
				noScore("rest", "Počitek"),
				noScore("straight_on", "Nič posebnega, takoj naprej"),
			}},
		slot:    SlotFinal,
		purpose: "Preveriti navade po treningu pri pogosti utrujenosti mišic.",
		eligible: func(a Answers) bool {
			return has(a, "training_intensity", "hard") || (trainsRegularly(a) && has(a, "soreness", "often"))
		},
		priority: func(a Answers) int {
			return either(has(a, "training_intensity", "hard") && has(a, "soreness", "often"), 92, 60)
		},
		because: func(a Answers) []string {
			_, ok := a["training_intensity"]
			return append(ifThen(ok, "training_intensity"), ifThen(has(a, "soreness", "often"), "soreness")...)
		},
	},
	{
		Question: Question{ID: "energy_dip", Area: AreaWellbeing, Kind: "choice",
			Text: "Kdaj čez dan je tvoja energija najnižja?",
			Options: []Option{
				noScore("morning", "Zjutraj"),
				noScore("after_lunch", "Po kosilu"),
				noScore("evening", "Zvečer"),
				noScore("varies", "Vsak dan drugače"),
			}},
		slot:     SlotFinal,
		purpose:  "Najti del dneva, ko energija pade.",
		eligible: func(a Answers) bool { return has(a, "energy", "1", "2") },
		priority: func(a Answers) int { return either(has(a, "energy", "1"), 80, 55) },
		because: func(a Answers) []string {
			return append([]string{"energy"}, ifThen(shortSleep(a), "sleep_hours")...)
		},
	},
	{
		Question: Question{ID: "movement_pref", Area: AreaTraining, Kind: "choice",
			Text: "Katero gibanje bi ti bilo najbolj všeč?",
			Options: []Option{
				noScore("walk", "Hoja ali kolo v vsakdanu"),
				noScore("home", "Kratka vadba doma"),
				noScore("group", "Skupinska vadba ali šport"),
				noScore("unsure", "Še ne vem"),
			}},
		slot:     SlotFinal,
		purpose:  "Predlagati začetek gibanja, ki ga bo oseba res vzdržala.",
		eligible: func(a Answers) bool { return has(a, "training_days", "0_1") },
		priority: func(Answers) int { return 85 },
		because: func(a Answers) []string {
			_, ok := a["training_barrier"]
			return append([]string{"training_days"}, ifThen(ok, "training_barrier")...)
		},
	},
	{
		Question: Question{ID: "focus", Area: AreaWellbeing, Kind: "choice",
			Text: "Kaj bi najraje izboljšal/-a v naslednjem mesecu?",
			Options: []Option{
				noScore("sleep", "Spanje"),
				noScore("energy", "Energijo čez dan"),
				noScore("calm", "Več miru"),
				noScore("fitness", "Kondicijo"),
			}},
		slot:     SlotFinal,
		purpose:  "Ko ni izrazite težave: kaj osebo najbolj zanima.",
		eligible: always,
		priority: func(Answers) int { return 1 },
		because:  func(Answers) []string { return nil },
	},
}

var followUpByID = func() map[string]*followUpDef {
	m := make(map[string]*followUpDef, len(followUps))
	for i := range followUps {
		m[followUps[i].ID] = &followUps[i]
	}
	return m
}()

// Candidates returns the eligible follow-ups for a slot, most relevant first. Never empty.
func Candidates(slot SlotID, a Answers) []*followUpDef {
	type ranked struct {
		f *followUpDef
		p int
	}
	var list []ranked
	for i := range followUps {
		f := &followUps[i]
		if f.slot == slot && f.eligible(a) {
			list = append(list, ranked{f, f.priority(a)})
		}
	}
	// insertion sort: stable, and the list is tiny
	for i := 1; i < len(list); i++ {
		for j := i; j > 0 && list[j].p > list[j-1].p; j-- {
			list[j], list[j-1] = list[j-1], list[j]
		}
	}
	out := make([]*followUpDef, len(list))
	for i, r := range list {
		out[i] = r.f
	}
	return out
}

// phrases build the "why this question" line from answers; the AI never writes it.
var phrases = map[string]map[string]string{
	"sleep_hours":        {"lt6": "spiš manj kot 6 ur", "6_7": "spiš 6–7 ur"},
	"sleep_quality":      {"tired": "se zbujaš utrujeno", "sometimes": "se včasih zbudiš utrujeno", "rested": "se zbujaš spočito"},
	"sleep_regularity":   {"no": "greš spat ob zelo različnih urah", "mostly": "se ritem spanja med vikendom spremeni"},
	"training_days":      {"0_1": "se trenutno malo giblješ", "2_3": "treniraš 2–3-krat na teden", "4_5": "treniraš 4–5-krat na teden", "6_7": "treniraš skoraj vsak dan"},
	"training_barrier":   {"time": "ti primanjkuje časa", "energy": "ti primanjkuje energije", "motivation": "se težko spraviš", "none": "te nič posebej ne ovira"},
	"training_intensity": {"hard": "so tvoji treningi zelo naporni", "mixed": "imaš mešane treninge", "easy": "imaš lahke treninge"},
	"soreness":           {"often": "so mišice pogosto zategnjene"},
	"energy":             {"1": "imaš nizko energijo", "2": "ti energija niha"},
	"stress_level":       {"high": "imaš precej stresa", "very": "imaš veliko stresa"},
	"relax":              {"rarely": "si redko vzameš čas zase"},
}

func reasonFor(f *followUpDef, a Answers) string {
	var parts []string
	for _, qid := range f.because(a) {
		if p, ok := phrases[qid][a[qid]]; ok {
			parts = append(parts, p)
		}
	}
	switch len(parts) {
	case 0:
		return "Za konec: da bodo predlogi še bolj tvoji."
	case 1:
		return "Ker " + parts[0] + "."
	}
	return "Ker " + strings.Join(parts[:len(parts)-1], ", ") + " in " + parts[len(parts)-1] + "."
}
