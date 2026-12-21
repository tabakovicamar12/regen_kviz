package quiz

var AreaLabels = map[AreaID]string{
	AreaSleep:     "Spanje",
	AreaTraining:  "Trening",
	AreaWellbeing: "Počutje",
	AreaStress:    "Stres",
}

// AreaWeights sum to 1.
var AreaWeights = map[AreaID]float64{
	AreaSleep:     0.3,
	AreaTraining:  0.25,
	AreaWellbeing: 0.2,
	AreaStress:    0.25,
}

type questionDef struct {
	Question
	showIf func(Answers) bool
}

func pts(n int) *int { return &n }

func opt(id, label string, points int) Option {
	return Option{ID: id, Label: label, Points: pts(points)}
}

func noScore(id, label string) Option { return Option{ID: id, Label: label} }

func has(a Answers, qid string, ids ...string) bool {
	v, ok := a[qid]
	if !ok {
		return false
	}
	for _, id := range ids {
		if v == id {
			return true
		}
	}
	return false
}

func trainsRegularly(a Answers) bool {
	v, ok := a["training_days"]
	return ok && v != "0_1"
}

// questions are listed in path order. Branching: training_barrier (0–1 days)
// versus training_intensity + rest_days (regular training).
var questions = []questionDef{
	{Question: Question{
		ID: "sleep_quality", Area: AreaSleep, Kind: "choice",
		Text: "Kako se navadno počutiš, ko se zbudiš?",
		Options: []Option{
			opt("rested", "Spočito, pripravljen/-a na dan", 100),
			opt("sometimes", "Včasih utrujeno", 55),
			opt("tired", "Skoraj vedno utrujeno", 10),
		},
	}},
	{Question: Question{
		ID: "sleep_regularity", Area: AreaSleep, Kind: "choice",
		Text: "Ali greš spat in vstaneš ob podobni uri?",
		Note: "Tudi med vikendom.",
		Options: []Option{
			opt("yes", "Da, skoraj vedno", 100),
			opt("mostly", "Večinoma, razen vikendov", 65),
			opt("no", "Ne, zelo različno", 20),
		},
	}},
	{Question: Question{
		ID: "sleep_hours", Area: AreaSleep, Kind: "scale",
		Text: "Koliko ur ponavadi spiš med tednom?",
		Note: "Večina odraslih potrebuje 7–9 ur.",
		Options: []Option{
			opt("lt6", "Manj kot 6", 15),
			opt("6_7", "6–7", 55),
			opt("7_8", "7–8", 95),
			opt("8plus", "8+", 100),
		},
	}},
	{Question: Question{
		ID: "training_days", Area: AreaTraining, Kind: "scale",
		Text: "Koliko dni na teden treniraš ali se namensko giblješ?",
		Note: "Šteje vse: tek, fitnes, kolo, ples, hitra hoja.",
		Options: []Option{
			opt("0_1", "0–1", 35),
			opt("2_3", "2–3", 85),
			opt("4_5", "4–5", 100),
			opt("6_7", "6–7", 80),
		},
	}},
	{
		Question: Question{
			ID: "training_barrier", Area: AreaTraining, Kind: "choice",
			Text: "Kaj te najpogosteje ovira pri gibanju?",
			Options: []Option{
				noScore("time", "Pomanjkanje časa"),
				noScore("energy", "Premalo energije"),
				noScore("motivation", "Težko se spravim"),
				noScore("none", "Nič posebnega"),
			},
		},
		showIf: func(a Answers) bool { return has(a, "training_days", "0_1") },
	},
	{
		Question: Question{
			ID: "training_intensity", Area: AreaTraining, Kind: "choice",
			Text: "Kako naporni so tvoji treningi večinoma?",
			Options: []Option{
				opt("easy", "Lahki – med njimi se lahko pogovarjam", 85),
				opt("mixed", "Mešano – nekaj lahkih, nekaj napornih", 100),
				opt("hard", "Skoraj vedno zelo naporni", 55),
			},
		},
		showIf: trainsRegularly,
	},
	{
		Question: Question{
			ID: "rest_days", Area: AreaTraining, Kind: "scale",
			Text: "Koliko dni na teden imaš brez napornega treninga?",
			Options: []Option{
				opt("0", "0", 20),
				opt("1", "1", 60),
				opt("2", "2", 95),
				opt("3plus", "3+", 100),
			},
		},
		showIf: trainsRegularly,
	},
	{Question: Question{
		ID: "energy", Area: AreaWellbeing, Kind: "scale",
		Text: "Kakšna je tvoja energija čez dan?",
		Options: []Option{
			opt("1", "Nizka", 15),
			opt("2", "Niha", 50),
			opt("3", "Dobra", 85),
			opt("4", "Odlična", 100),
		},
	}},
	{Question: Question{
		ID: "soreness", Area: AreaWellbeing, Kind: "choice",
		Text: "Kako pogosto se počutiš zategnjeno ali boleče v mišicah?",
		Options: []Option{
			opt("rarely", "Redko", 100),
			opt("after_hard", "Po napornejših dneh", 75),
			opt("often", "Skoraj vedno, po več dni", 20),
		},
	}},
	{Question: Question{
		ID: "stress_level", Area: AreaStress, Kind: "scale",
		Text: "Kako stresna sta bila zadnja dva tedna?",
		Options: []Option{
			opt("low", "Mirno", 100),
			opt("mild", "Malo", 75),
			opt("high", "Precej", 40),
			opt("very", "Zelo", 10),
		},
	}},
	{Question: Question{
		ID: "relax", Area: AreaStress, Kind: "choice",
		Text: "Kako pogosto si vzameš čas samo za sprostitev?",
		Note: "Sprehod, branje, glasba, druženje – karkoli te umiri.",
		Options: []Option{
			opt("daily", "Skoraj vsak dan", 100),
			opt("weekly", "Nekajkrat na teden", 70),
			opt("rarely", "Redko ali nikoli", 20),
		},
	}},
}

// shortLabels name the questions on the result screen.
var shortLabels = map[string]string{
	"sleep_quality":      "Jutranje počutje",
	"sleep_regularity":   "Reden ritem",
	"sleep_hours":        "Ure spanja",
	"training_days":      "Dnevi treninga",
	"training_barrier":   "Ovira",
	"training_intensity": "Napornost",
	"rest_days":          "Lahki dnevi",
	"energy":             "Energija",
	"soreness":           "Mišice",
	"stress_level":       "Stres",
	"relax":              "Sprostitev",
	"sleep_disruptor":    "Večer",
	"wake_up":            "Vstajanje",
	"naps":               "Dremež",
	"training_time":      "Čas treninga",
	"stress_source":      "Vir stresa",
	"after_training":     "Po treningu",
	"energy_dip":         "Padec energije",
	"movement_pref":      "Želeno gibanje",
}

var questionByID = func() map[string]*questionDef {
	m := make(map[string]*questionDef, len(questions))
	for i := range questions {
		m[questions[i].ID] = &questions[i]
	}
	return m
}()

// questionOf returns a base question or a follow-up.
func questionOf(id string) *Question {
	if q, ok := questionByID[id]; ok {
		return &q.Question
	}
	if f, ok := followUpByID[id]; ok {
		return &f.Question
	}
	return nil
}

func optionOf(qid string, a Answers) *Option {
	q := questionOf(qid)
	if q == nil {
		return nil
	}
	return q.option(a[qid])
}

func labelOf(qid string) string {
	if l, ok := shortLabels[qid]; ok {
		return l
	}
	return questionOf(qid).Text
}
