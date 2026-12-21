package quiz

import (
	"fmt"
	"sort"
	"strings"
)

// Insights ("Povezave v tvojih odgovorih") explain how two or three answers affect each other.
// Same ground rules as the suggestions; each lists the answers it rests on.

type insightDef struct {
	id      string
	applies func(Answers) bool
	weight  func(Answers) int
	text    func(Answers) string
	basedOn func(Answers) []string
}

func sleepText(a Answers) string {
	if has(a, "sleep_hours", "lt6") {
		return "manj kot 6 ur"
	}
	return "6–7 ur"
}

func stressed(a Answers) bool { return has(a, "stress_level", "high", "very") }

func constW(n int) func(Answers) int { return func(Answers) int { return n } }

var insightDefs = []insightDef{
	{
		id:      "late_training_short_sleep",
		applies: func(a Answers) bool { return has(a, "training_time", "late") && shortSleep(a) },
		weight:  constW(90),
		text: func(a Answers) string {
			return "Treniraš pozno zvečer in spiš " + sleepText(a) + ". Po napornem treningu telo potrebuje nekaj časa, da se umiri, zato se večer zamakne in spanec skrajša."
		},
		basedOn: ids("training_time", "sleep_hours"),
	},
	{
		id:      "screens_short_sleep",
		applies: func(a Answers) bool { return has(a, "sleep_disruptor", "screen") && shortSleep(a) },
		weight:  constW(85),
		text: func(a Answers) string {
			return "Zvečer te pokonci držijo zasloni in spiš " + sleepText(a) + ". Prav tu je najlažje pridobiti čas za spanje: ko zaslon ugasne prej, se tudi dan konča prej."
		},
		basedOn: ids("sleep_disruptor", "sleep_hours"),
	},
	{
		id:      "load_without_rest",
		applies: func(a Answers) bool { return has(a, "training_intensity", "hard") && has(a, "rest_days", "0", "1") },
		weight:  func(a Answers) int { return either(has(a, "rest_days", "0"), 88, 75) },
		text:    text("Treningi so večinoma zelo naporni, lahkih dni pa je malo. Telo se okrepi med počitkom, zato je lahek dan del treninga in ne izgubljen dan."),
		basedOn: ids("training_intensity", "rest_days"),
	},
	{
		id: "sore_and_hard",
		applies: func(a Answers) bool {
			return has(a, "soreness", "often") && (has(a, "training_intensity", "hard") || has(a, "rest_days", "0"))
		},
		weight: constW(80),
		text: func(a Answers) string {
			detail := "dneva brez napornega treninga pa ni"
			if has(a, "training_intensity", "hard") {
				detail = "treningi pa večinoma naporni"
			}
			return "Mišice so pogosto zategnjene, " + detail + ". To je lahko znak, da obnova ne dohaja napora. Če bolečina ne popusti, se posvetuj z zdravnikom ali fizioterapevtom."
		},
		basedOn: func(a Answers) []string {
			if has(a, "training_intensity", "hard") {
				return []string{"soreness", "training_intensity"}
			}
			return []string{"soreness", "rest_days"}
		},
	},
	{
		id:      "stress_no_recovery",
		applies: func(a Answers) bool { return stressed(a) && has(a, "relax", "rarely") },
		weight:  func(a Answers) int { return either(has(a, "stress_level", "very"), 87, 78) },
		text:    text("Imaš precej stresa in si redko vzameš čas zase. Brez kratkih odmorov se napetost čez teden nabira, zato šteje že nekaj minut na dan."),
		basedOn: ids("stress_level", "relax"),
	},
	{
		id:      "thoughts_and_stress",
		applies: func(a Answers) bool { return has(a, "sleep_disruptor", "thoughts") && stressed(a) },
		weight:  constW(84),
		text:    text("Zvečer te drži pokonci premlevanje, čez dan pa imaš precej stresa. Kratka večerna rutina za umiritev lahko pomaga pri obojem hkrati."),
		basedOn: ids("sleep_disruptor", "stress_level"),
	},
	{
		id:      "short_sleep_low_energy",
		applies: func(a Answers) bool { return shortSleep(a) && has(a, "energy", "1", "2") },
		weight:  func(a Answers) int { return either(has(a, "energy", "1"), 82, 70) },
		text: func(a Answers) string {
			level := "niha"
			if has(a, "energy", "1") {
				level = "ostaja nizka"
			}
			return "Spiš " + sleepText(a) + ", energija pa ti čez dan " + level + ". Spanec je prvi vir energije, zato je več spanca dober prvi korak, preden spreminjaš kaj drugega."
		},
		basedOn: ids("sleep_hours", "energy"),
	},
	{
		id:      "irregular_snooze",
		applies: func(a Answers) bool { return has(a, "sleep_regularity", "no", "mostly") && has(a, "wake_up", "snooze") },
		weight:  constW(65),
		text:    text("Ura spanja se ti spreminja, zjutraj pa budilko prestavljaš. Stalna ura vstajanja pomaga, da se telo zvečer samo pravočasno utrudi."),
		basedOn: ids("sleep_regularity", "wake_up"),
	},
	{
		id:      "little_movement_low_energy",
		applies: func(a Answers) bool { return has(a, "training_days", "0_1") && has(a, "energy", "1", "2") },
		weight:  constW(80),
		text:    text("Trenutno se malo giblješ, energija pa je nizka. Lahko gibanje energijo pogosto prej dvigne kot porabi, zato je že 10 minut hoje dober začetek."),
		basedOn: ids("training_days", "energy"),
	},
	{
		id:      "balanced", // fallback, so the section is never empty
		applies: always,
		weight:  constW(1),
		text:    text("Spanje, gibanje in počitek imaš v dobrem ravnovesju. Ko pride naporno obdobje (tekma, nov program, zahteven teden), najprej zaščiti spanec."),
		basedOn: func(a Answers) []string {
			if answered(a, "rest_days") {
				return []string{"sleep_hours", "rest_days"}
			}
			return []string{"sleep_hours", "training_days"}
		},
	},
}

// insightCandidates: applicable insights, most important first. "balanced" only when nothing else applies.
func insightCandidates(a Answers) []*insightDef {
	type ranked struct {
		d *insightDef
		w int
	}
	var list []ranked
	for i := range insightDefs {
		d := &insightDefs[i]
		if !d.applies(a) {
			continue
		}
		complete := true
		for _, q := range d.basedOn(a) {
			complete = complete && answered(a, q)
		}
		if complete {
			list = append(list, ranked{d, d.weight(a)})
		}
	}
	sort.SliceStable(list, func(i, j int) bool { return list[i].w > list[j].w })
	var all, specific []*insightDef
	for _, r := range list {
		all = append(all, r.d)
		if r.d.id != "balanced" {
			specific = append(specific, r.d)
		}
	}
	if len(specific) > 0 {
		return specific
	}
	return all
}

func insightIDs(a Answers) []string {
	var out []string
	for _, d := range insightCandidates(a) {
		out = append(out, d.id)
	}
	return out
}

// insights returns 1–2 insights: the selector's validated choice or the top 2 by the rules.
// "In balance" is said only when every area is at least 70; otherwise we name the area that
// lowers the total the most (weight × missing points, exactly how the total is computed).
func insights(a Answers, chosen []string) []Insight {
	cands := insightCandidates(a)
	if len(cands) == 1 && cands[0].id == "balanced" {
		if w, ok := weakestArea(a); ok {
			return []Insight{w}
		}
	}
	var picked []*insightDef
	if chosen != nil {
		for _, id := range chosen {
			for _, d := range cands {
				if d.id == id {
					picked = append(picked, d)
				}
			}
		}
	} else {
		picked = cands[:min(2, len(cands))]
	}
	out := []Insight{}
	for _, d := range picked {
		in := Insight{ID: d.id, Text: d.text(a), BasedOn: []BasedOn{}}
		for _, qid := range d.basedOn(a) {
			in.BasedOn = append(in.BasedOn, BasedOn{QuestionID: qid, Label: labelOf(qid), Answer: optionOf(qid, a).Label})
		}
		out = append(out, in)
	}
	return out
}

func weakestArea(a Answers) (Insight, bool) {
	parts := Breakdown(a)
	sort.SliceStable(parts, func(i, j int) bool {
		return parts[i].Weight*float64(100-parts[i].Score) > parts[j].Weight*float64(100-parts[j].Score)
	})
	w := parts[0]
	if w.Score >= 70 {
		return Insight{}, false
	}
	items := append([]BreakdownItem(nil), w.Items...)
	sort.SliceStable(items, func(i, j int) bool { return items[i].Points < items[j].Points })
	var low []BreakdownItem
	for _, it := range items {
		if it.Points < 70 {
			low = append(low, it)
		}
	}
	if len(low) == 0 {
		low = items
	}
	low = low[:min(2, len(low))]
	in := Insight{
		ID: "weakest_area",
		Text: fmt.Sprintf("Tvojo skupno oceno najbolj zniža področje %s (%d od 100). Tam lahko pridobiš največ točk.",
			strings.ToLower(w.Label), w.Score),
		BasedOn: []BasedOn{},
	}
	for _, it := range low {
		in.BasedOn = append(in.BasedOn, BasedOn{QuestionID: it.QuestionID, Label: labelOf(it.QuestionID), Answer: it.Answer})
	}
	return in, true
}
