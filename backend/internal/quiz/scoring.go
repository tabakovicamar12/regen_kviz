package quiz

import (
	"math"
	"strconv"
	"strings"
)

// roundJS matches JavaScript's Math.round, so the mock API and the server agree to the point.
func roundJS(x float64) int { return int(math.Floor(x + 0.5)) }

func clamp(n int) int { return max(0, min(100, n)) }

// combos move an area score when answers reinforce each other. Base questions only.
var combos = []struct {
	area   AreaID
	label  string
	points int
	when   func(Answers) bool
}{
	{AreaTraining, "Zelo naporni treningi brez lahkega dne", -15, func(a Answers) bool {
		return has(a, "training_intensity", "hard") && has(a, "rest_days", "0")
	}},
	{AreaTraining, "Naporni treningi in pogosto zategnjene mišice", -5, func(a Answers) bool {
		return has(a, "training_intensity", "hard") && has(a, "soreness", "often")
	}},
	{AreaSleep, "Manj kot 6 ur spanja ob 4 ali več treningih na teden", -8, func(a Answers) bool {
		return has(a, "sleep_hours", "lt6") && has(a, "training_days", "4_5", "6_7")
	}},
	{AreaSleep, "Dovolj spanja ob rednem ritmu", 5, func(a Answers) bool {
		return has(a, "sleep_hours", "7_8", "8plus") && has(a, "sleep_regularity", "yes")
	}},
	{AreaStress, "Veliko stresa in skoraj nič časa zase", -8, func(a Answers) bool {
		return has(a, "stress_level", "high", "very") && has(a, "relax", "rarely")
	}},
	{AreaWellbeing, "Nizka energija ob manj kot 6 urah spanja", -5, func(a Answers) bool {
		return has(a, "energy", "1") && has(a, "sleep_hours", "lt6")
	}},
}

// Breakdown is the single source of truth for area scores: average of the answer points
// in the area plus the combination rules, rounded and clamped to 0–100.
func Breakdown(a Answers) []AreaBreakdown {
	path := basePath(a)
	out := make([]AreaBreakdown, 0, len(Areas))
	for _, area := range Areas {
		b := AreaBreakdown{Area: area, Label: AreaLabels[area], Weight: AreaWeights[area],
			Items: []BreakdownItem{}, Adjustments: []Adjustment{}}
		sum := 0
		for _, id := range path {
			q := questionByID[id]
			o := optionOf(id, a)
			if q.Area != area || o == nil || o.Points == nil {
				continue
			}
			b.Items = append(b.Items, BreakdownItem{QuestionID: id, Question: q.Text, Answer: o.Label, Points: *o.Points})
			sum += *o.Points
		}
		adj := 0
		for _, c := range combos {
			if c.area == area && c.when(a) {
				b.Adjustments = append(b.Adjustments, Adjustment{Label: c.label, Points: c.points})
				adj += c.points
			}
		}
		avg := 0.0
		if len(b.Items) > 0 {
			avg = float64(sum) / float64(len(b.Items))
		}
		b.Score = clamp(roundJS(avg + float64(adj)))
		out = append(out, b)
	}
	return out
}

func TotalScore(parts []AreaBreakdown) int {
	sum := 0.0
	for _, p := range parts {
		sum += float64(p.Score) * AreaWeights[p.Area]
	}
	return clamp(roundJS(sum))
}

func ScoreOf(a Answers) int { return TotalScore(Breakdown(a)) }

// AnswerCode is FNV-1a over the canonical answers, the same code the frontend mock shows.
func AnswerCode(a Answers) string {
	h := uint32(0x811c9dc5)
	for _, c := range []byte(canonical(a)) {
		h ^= uint32(c)
		h *= 0x01000193
	}
	code := strings.ToUpper(strconv.FormatUint(uint64(h), 36))
	for len(code) < 7 {
		code = "0" + code
	}
	return code
}

// WhatIf re-scores the answers with one answer changed. Alternatives that would open a
// different branch are skipped, since their score depends on answers we do not have.
// Questions behind the suggestions come first.
func WhatIfs(a Answers, priority []string) []WhatIf {
	base := ScoreOf(a)
	var path []string
	for _, id := range basePath(a) {
		if _, ok := a[id]; ok {
			path = append(path, id)
		}
	}
	var order []string
	for _, id := range priority {
		if contains(path, id) && !contains(order, id) {
			order = append(order, id)
		}
	}
	for _, id := range path {
		if !contains(order, id) {
			order = append(order, id)
		}
	}
	out := []WhatIf{}
	for _, qid := range order {
		q := questionByID[qid]
		cur := optionOf(qid, a)
		if cur == nil || cur.Points == nil {
			continue
		}
		var alts []Alternative
		for _, o := range q.Options {
			if o.ID == cur.ID || o.Points == nil {
				continue
			}
			next := a.clone()
			next[qid] = o.ID
			next = Prune(next, nil)
			if !baseComplete(next) {
				continue
			}
			s := ScoreOf(next)
			alts = append(alts, Alternative{OptionID: o.ID, Label: o.Label, Score: s, Delta: s - base})
		}
		if len(alts) > 0 {
			out = append(out, WhatIf{QuestionID: qid, Label: labelOf(qid), Question: q.Text,
				Current: OptionRef{OptionID: cur.ID, Label: cur.Label}, Alternatives: alts})
		}
	}
	return out
}

// ComputeResult builds the result. choice comes from the AI selector and is used only if both
// lists are valid subsets of the applicable library items; otherwise the rules order applies.
func ComputeResult(sessionID string, a Answers, p Picks, choice *ResultChoice) (*QuizResult, error) {
	if !IsComplete(a, p) {
		return nil, newErr(ErrNotFinished, "Kviz še ni končan.")
	}
	parts := Breakdown(a)
	areas := make([]AreaScore, len(parts))
	for i, b := range parts {
		areas[i] = AreaScore{Area: b.Area, Label: b.Label, Score: b.Score}
	}

	var okInsights, okSuggestions []string
	if choice != nil {
		okInsights = ValidSubset(choice.InsightIDs, insightIDs(a), 2)
		okSuggestions = ValidSubset(choice.SuggestionIDs, suggestionIDs(a), 3)
	}
	aiUsed := okInsights != nil && okSuggestions != nil
	chosenBy := ChosenByRules
	if !aiUsed {
		okInsights, okSuggestions = nil, nil
	} else {
		chosenBy = ChosenByAI
	}

	tips := suggestions(a, okSuggestions)
	var behind []string
	for _, t := range tips {
		for _, b := range t.Because {
			behind = append(behind, b.QuestionID)
		}
	}
	return &QuizResult{
		SessionID:   sessionID,
		Score:       TotalScore(parts),
		Areas:       areas,
		Breakdown:   parts,
		Insights:    insights(a, okInsights),
		Suggestions: tips,
		ChosenBy:    chosenBy,
		WhatIf:      WhatIfs(a, behind),
		AnswerCode:  AnswerCode(a),
	}, nil
}

// ResultChoices lists what a selector may choose from for these answers (ids and our texts).
func ResultChoices(a Answers) ResultInput {
	in := ResultInput{Answers: answerTexts(a)}
	for _, d := range insightCandidates(a) {
		in.Insights = append(in.Insights, Candidate{ID: d.id, Text: d.text(a)})
	}
	for _, r := range suggestionCandidates(a) {
		in.Suggestions = append(in.Suggestions, Candidate{ID: r.id, Text: r.title + ": " + r.body(a)})
	}
	in.Want.Insights, in.Want.Suggestions = 2, 3
	return in
}
