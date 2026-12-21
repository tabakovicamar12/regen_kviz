package quiz

// Suggestion library. Every text is our own wording of general public guidance
// (sources in docs/adaptivna-vprasanja.md): habits only, never a diagnosis, medicine,
// supplement or dose.

type rule struct {
	id      string
	weight  func(Answers) int // 0 = does not apply
	title   string
	body    func(Answers) string
	because func(Answers) []string
}

func text(s string) func(Answers) string { return func(Answers) string { return s } }
func ids(list ...string) func(Answers) []string {
	return func(Answers) []string { return list }
}

func answered(a Answers, qid string) bool { _, ok := a[qid]; return ok }

var rules = []rule{
	{
		id: "sleep_more",
		weight: func(a Answers) int {
			return either(has(a, "sleep_hours", "lt6"), 100, either(has(a, "sleep_hours", "6_7"), 70, 0))
		},
		title: "Podaljšaj spanec za 30 minut",
		body:  text("Vsaj 4 večere na teden pojdi spat pol ure prej. Zadnjo uro pred spanjem odloži telefon in zatemni prostor."),
		because: func(a Answers) []string {
			return append([]string{"sleep_hours"}, ifThen(has(a, "sleep_quality", "tired", "sometimes"), "sleep_quality")...)
		},
	},
	{
		id: "sleep_rhythm",
		weight: func(a Answers) int {
			return either(has(a, "sleep_regularity", "no"), 75,
				either(has(a, "sleep_regularity", "mostly") && has(a, "sleep_quality", "tired", "sometimes"), 45, 0))
		},
		title: "Ustali uro vstajanja",
		body:  text("Izberi uro vstajanja in se je drži tudi med vikendom (±1 ura). Reden ritem telesu olajša, da se zvečer samo utrudi."),
		because: func(a Answers) []string {
			return append([]string{"sleep_regularity"}, ifThen(has(a, "sleep_quality", "tired", "sometimes"), "sleep_quality")...)
		},
	},
	{
		id:     "screen_curfew",
		weight: func(a Answers) int { return either(has(a, "sleep_disruptor", "screen"), 82, 0) },
		title:  "Zadnja ura brez zaslona",
		body:   text("Uro pred spanjem odloži telefon izven spalnice in ugasni TV. Namesto tega izberi knjigo, tuš ali mirno glasbo."),
		because: func(a Answers) []string {
			return append([]string{"sleep_disruptor"}, ifThen(shortSleep(a), "sleep_hours")...)
		},
	},
	{
		id:     "worry_note",
		weight: func(a Answers) int { return either(has(a, "sleep_disruptor", "thoughts"), 80, 0) },
		title:  "Misli zapiši na papir",
		body:   text("Zvečer si v 2–3 minutah zapiši, kaj te skrbi in kaj te jutri čaka. Ko je zapisano, se misli laže umirijo."),
		because: func(a Answers) []string {
			return append([]string{"sleep_disruptor"}, ifThen(has(a, "stress_level", "high", "very"), "stress_level")...)
		},
	},
	{
		id:      "room_setup",
		weight:  func(a Answers) int { return either(has(a, "sleep_disruptor", "room"), 72, 0) },
		title:   "Temna, tiha in hladnejša soba",
		body:    text("Zatemni okna, utišaj vire hrupa in pred spanjem prezrači sobo. V temni, tihi in hladnejši sobi se laže zaspi."),
		because: ids("sleep_disruptor"),
	},
	{
		id:      "protect_bedtime",
		weight:  func(a Answers) int { return either(has(a, "sleep_disruptor", "schedule"), 62, 0) },
		title:   "Zaščiti čas za spanje",
		body:    text("Ko je urnik pozen, si določi uro, ko se dan konča, in jo varuj kot sestanek. Šteje že 20 minut prej."),
		because: ids("sleep_disruptor", "sleep_hours"),
	},
	{
		id:      "no_snooze",
		weight:  func(a Answers) int { return either(has(a, "wake_up", "snooze"), 60, 0) },
		title:   "Vstani ob prvem zvonjenju",
		body:    text("Budilko nastavi na uro, ko res vstaneš, in jo postavi stran od postelje. Tako se ne prebujaš večkrat zapored."),
		because: ids("wake_up", "sleep_regularity"),
	},
	{
		id:      "short_naps",
		weight:  func(a Answers) int { return either(has(a, "naps", "long"), 55, 0) },
		title:   "Dremež naj bo kratek",
		body:    text("Če dremaš, naj dremež traja največ 20–30 minut in ne bo pozno popoldne, da zvečer laže zaspiš."),
		because: ids("naps", "sleep_quality"),
	},
	{
		id:     "earlier_hard_sessions",
		weight: func(a Answers) int { return either(has(a, "training_time", "late"), 78, 0) },
		title:  "Naporne treninge prestavi prej",
		body:   text("Če lahko, naj bo naporen trening končan vsaj 2–3 ure pred spanjem. Pozno zvečer raje izberi lažjo vadbo ali raztezanje."),
		because: func(a Answers) []string {
			if shortSleep(a) {
				return []string{"training_time", "sleep_hours"}
			}
			return []string{"training_time", "sleep_quality"}
		},
	},
	{
		id:     "cooldown",
		weight: func(a Answers) int { return either(has(a, "after_training", "straight_on"), 74, 0) },
		title:  "5 minut ohlajanja po treningu",
		body:   text("Po napornem treningu si vzemi 5 minut za lahko gibanje in raztezanje, preden greš naprej. Telo tako laže preklopi na počitek."),
		because: func(a Answers) []string {
			return append([]string{"after_training"}, ifThen(has(a, "soreness", "often"), "soreness")...)
		},
	},
	{
		id:      "lunch_walk",
		weight:  func(a Answers) int { return either(has(a, "energy_dip", "after_lunch"), 52, 0) },
		title:   "Kratek sprehod po kosilu",
		body:    text("Po kosilu pojdi za 10 minut na sprehod in sredi dneva izberi lažji obrok. Popoldanski padec energije bo manjši."),
		because: ids("energy_dip", "energy"),
	},
	{
		id: "add_easy_day",
		weight: func(a Answers) int {
			return either(has(a, "training_intensity", "hard") && has(a, "rest_days", "0", "1"), 95,
				either(has(a, "rest_days", "0"), 70, 0))
		},
		title: "Dodaj lahek dan",
		body:  text("Vsaj 1–2 dneva na teden naj bosta lahka (sprehod, raztezanje, lagodna vožnja). Napredek nastane med počitkom, ne samo med treningom."),
		because: func(a Answers) []string {
			return append([]string{"training_intensity", "rest_days"}, ifThen(has(a, "soreness", "often"), "soreness")...)
		},
	},
	{
		id:     "start_moving",
		weight: func(a Answers) int { return either(has(a, "training_days", "0_1"), 85, 0) },
		title:  "Začni z 10 minutami gibanja",
		body: func(a Answers) string {
			switch {
			case has(a, "movement_pref", "walk"):
				return "Začni z gibanjem, ki ga vtakneš v dan: 10 minut hitre hoje ali kolesa do službe, šole ali trgovine. Ponovi 3-krat na teden."
			case has(a, "movement_pref", "home"):
				return "Izberi kratko vadbo doma, 10–15 minut, dvakrat na teden ob istem času. Pomembnejša od trajanja je rednost."
			case has(a, "movement_pref", "group"):
				return "Poišči skupinsko vadbo ali rekreativno ekipo v bližini. Dogovorjen termin z drugimi te laže spravi od doma."
			case has(a, "training_barrier", "time"):
				return "Ni ti treba ure v fitnesu: 10 minut hitre hoje po kosilu ali do trgovine se šteje. Ponovi 3-krat na teden."
			case has(a, "training_barrier", "energy"):
				return "Začni z lahkim, kratkim sprehodom na svežem zraku – lahko gibanje energijo pogosto prej dvigne kot porabi."
			}
			return "Izberi dva fiksna termina na teden (npr. torek in četrtek ob 18h) za 15 minut gibanja, ki ti je všeč."
		},
		because: func(a Answers) []string {
			out := append([]string{"training_days"}, ifThen(answered(a, "training_barrier"), "training_barrier")...)
			return append(out, ifThen(answered(a, "movement_pref") && a["movement_pref"] != "unsure", "movement_pref")...)
		},
	},
	{
		id:     "mobility",
		weight: func(a Answers) int { return either(has(a, "soreness", "often"), 65, 0) },
		title:  "Dodaj nežno raztezanje",
		body:   text("Po treningu ali zvečer si vzemi 5–10 minut za lagodno raztezanje in mirno dihanje. Če bolečina ne popusti, se posvetuj z zdravnikom ali fizioterapevtom."),
		because: func(a Answers) []string {
			return append([]string{"soreness"}, ifThen(has(a, "training_intensity", "hard"), "training_intensity")...)
		},
	},
	{
		id: "daily_calm",
		weight: func(a Answers) int {
			return either(has(a, "stress_level", "very"), 90, either(has(a, "stress_level", "high"), 75, 0))
		},
		title: "Vsak dan 5 minut za umiritev",
		body: func(a Answers) string {
			switch {
			case has(a, "stress_source", "sport"):
				return "Tudi treningi so obremenitev. V najzahtevnejših tednih si vsak dan vzemi 5 minut za mirno dihanje in dodaj en lažji dan."
			case has(a, "stress_source", "work"):
				return "Med delom ali učenjem si na približno 90 minut vzemi 3 minute brez zaslona, zvečer pa 5 minut tišine ali kratek sprehod."
			}
			return "Enkrat na dan za 5 minut odloži telefon: počasno dihanje, kratek sprehod ali tišina. Najlaže je, če to vežeš na obstoječo navado, npr. po kosilu."
		},
		because: func(a Answers) []string {
			out := append([]string{"stress_level"}, ifThen(answered(a, "stress_source"), "stress_source")...)
			return append(out, ifThen(has(a, "relax", "rarely", "weekly"), "relax")...)
		},
	},
	{
		id:      "plan_rest",
		weight:  func(a Answers) int { return either(has(a, "relax", "rarely"), 60, 0) },
		title:   "Sprostitev vpiši v koledar",
		body:    text("Čas zase načrtuj tako kot trening: dva termina na teden, ki ju ne prestaviš. Sprostitev je del regeneracije, ne nagrada zanjo."),
		because: ids("relax"),
	},
	{
		id: "steady_energy",
		weight: func(a Answers) int {
			return either(has(a, "energy", "1"), 70, either(has(a, "energy", "2"), 45, 0))
		},
		title: "Redni obroki in voda",
		body:  text("Jej ob podobnih urah in ne preskakuj zajtrka ali kosila. Kozarec vode imej na vidnem mestu – žeja se pogosto čuti kot utrujenost."),
		because: func(a Answers) []string {
			return append([]string{"energy"}, ifThen(shortSleep(a), "sleep_hours")...)
		},
	},
}

// keepRules fill up to two suggestions when (almost) nothing triggers.
var keepRules = []rule{
	{
		id: "keep_sleep", weight: func(Answers) int { return 1 },
		title:   "Ohrani svoj spalni ritem",
		body:    text("Spanje ti gre dobro. Če pride naporno obdobje, ga varuj najprej – je temelj vse regeneracije."),
		because: ids("sleep_hours", "sleep_quality"),
	},
	{
		id: "keep_balance", weight: func(Answers) int { return 1 },
		title: "Nadaljuj z ravnovesjem",
		body:  text("Razmerje med naporom in počitkom je dobro. Ob večjih spremembah (tekma, nov program) dodaj en lahek dan več."),
		because: func(a Answers) []string {
			return append([]string{"training_days"}, ifThen(answered(a, "rest_days"), "rest_days")...)
		},
	},
}

// suggestionCandidates are the rules that apply, most important first (ties keep rule order).
func suggestionCandidates(a Answers) []*rule {
	type ranked struct {
		r *rule
		w int
	}
	var list []ranked
	for i := range rules {
		if w := rules[i].weight(a); w > 0 {
			list = append(list, ranked{&rules[i], w})
		}
	}
	for i := 1; i < len(list); i++ {
		for j := i; j > 0 && list[j].w > list[j-1].w; j-- {
			list[j], list[j-1] = list[j-1], list[j]
		}
	}
	out := make([]*rule, len(list))
	for i, x := range list {
		out[i] = x.r
	}
	return out
}

func suggestionIDs(a Answers) []string {
	var out []string
	for _, r := range suggestionCandidates(a) {
		out = append(out, r.id)
	}
	return out
}

func toSuggestion(r *rule, a Answers) Suggestion {
	s := Suggestion{ID: r.id, Title: r.title, Body: r.body(a), Because: []Because{}}
	for _, qid := range r.because(a) {
		if o := optionOf(qid, a); answered(a, qid) && o != nil {
			s.Because = append(s.Because, Because{QuestionID: qid, Question: questionOf(qid).Text, Answer: o.Label})
		}
	}
	return s
}

// suggestions returns 2–3 suggestions: the selector's validated choice, or the top 3 by the rules.
func suggestions(a Answers, chosen []string) []Suggestion {
	cands := suggestionCandidates(a)
	var picked []*rule
	if chosen != nil {
		for _, id := range chosen {
			for _, r := range cands {
				if r.id == id {
					picked = append(picked, r)
				}
			}
		}
	} else {
		picked = cands[:min(3, len(cands))]
	}
	out := []Suggestion{}
	for _, r := range picked {
		out = append(out, toSuggestion(r, a))
	}
	for i := 0; len(out) < 2 && i < len(keepRules); i++ {
		out = append(out, toSuggestion(&keepRules[i], a))
	}
	return out
}
