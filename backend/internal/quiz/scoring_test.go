package quiz

import (
	"math/rand"
	"strings"
	"testing"
)

func TestBestAnswersScore100(t *testing.T) {
	a, p := play(t, bestAnswers, nil, RulesSelector{})
	res, err := ComputeResult("s", a, p, nil)
	if err != nil {
		t.Fatal(err)
	}
	if res.Score != 100 {
		t.Fatalf("score = %d, want 100", res.Score)
	}
	// sleep average is 100, the +5 combination must be clamped
	if s := areaScore(res.Breakdown, AreaSleep); s != 100 {
		t.Fatalf("sleep = %d, want 100 (clamped)", s)
	}
}

func TestWorstAnswersHandComputed(t *testing.T) {
	a, p := play(t, worstAnswers, nil, RulesSelector{})
	parts := Breakdown(a)
	want := map[AreaID]int{
		AreaSleep:     7,  // (10+20+15)/3 = 15, −8 short sleep with 6–7 trainings
		AreaTraining:  32, // (80+55+20)/3 = 51.67, −15 hard without easy day, −5 hard + sore
		AreaWellbeing: 13, // (15+20)/2 = 17.5, −5 low energy + short sleep = 12.5, rounds up
		AreaStress:    7,  // (10+20)/2 = 15, −8 stress without time off
	}
	for area, w := range want {
		if got := areaScore(parts, area); got != w {
			t.Errorf("%s = %d, want %d", area, got, w)
		}
	}
	// 7×0.3 + 32×0.25 + 13×0.2 + 7×0.25 = 14.45
	res, _ := ComputeResult("s", a, p, nil)
	if res.Score != 14 {
		t.Fatalf("score = %d, want 14", res.Score)
	}
}

func TestBarrierAnswerDoesNotScore(t *testing.T) {
	base := Breakdown(inactiveAnswers)
	for _, opt := range []string{"time", "energy", "motivation", "none"} {
		got := Breakdown(with(inactiveAnswers, "training_barrier", opt))
		if areaScore(got, AreaTraining) != areaScore(base, AreaTraining) {
			t.Fatalf("training_barrier=%s changed the training score", opt)
		}
	}
	// training: only training_days counts (0–1 days = 35)
	if s := areaScore(base, AreaTraining); s != 35 {
		t.Fatalf("training = %d, want 35", s)
	}
}

func TestFollowUpsNeverChangeScore(t *testing.T) {
	for _, base := range []Answers{bestAnswers, worstAnswers, inactiveAnswers} {
		a, p := play(t, base, nil, RulesSelector{})
		want := ScoreOf(a)
		for _, f := range followUps {
			if _, on := a[f.ID]; !on {
				continue
			}
			for _, o := range f.Options {
				if got := ScoreOf(with(a, f.ID, o.ID)); got != want {
					t.Fatalf("%s=%s changed the score %d -> %d", f.ID, o.ID, want, got)
				}
			}
		}
		_ = p
	}
}

func TestScoreIsReproducible(t *testing.T) {
	a, p := play(t, worstAnswers, nil, RulesSelector{})
	first, _ := ComputeResult("one", a, p, nil)
	second, _ := ComputeResult("two", a.clone(), p, nil)
	if first.Score != second.Score || first.AnswerCode != second.AnswerCode {
		t.Fatal("same answers gave different results")
	}
	if AnswerCode(bestAnswers) == AnswerCode(worstAnswers) {
		t.Fatal("different answers gave the same answer code")
	}
}

func TestResultNeedsFinishedQuiz(t *testing.T) {
	_, err := ComputeResult("s", Answers{"sleep_quality": "rested"}, Picks{}, nil)
	if e, ok := err.(*Error); !ok || e.Code != ErrNotFinished {
		t.Fatalf("err = %v, want QUIZ_NOT_FINISHED", err)
	}
}

func TestSuggestionsPointToRealAnswers(t *testing.T) {
	for _, base := range []Answers{bestAnswers, worstAnswers, inactiveAnswers} {
		a, p := play(t, base, nil, RulesSelector{})
		res, _ := ComputeResult("s", a, p, nil)
		if n := len(res.Suggestions); n < 2 || n > 3 {
			t.Fatalf("got %d suggestions, want 2–3", n)
		}
		for _, s := range res.Suggestions {
			if len(s.Because) == 0 {
				t.Fatalf("suggestion %s has no answers behind it", s.ID)
			}
			for _, b := range s.Because {
				if _, ok := a[b.QuestionID]; !ok {
					t.Fatalf("suggestion %s cites unanswered %s", s.ID, b.QuestionID)
				}
			}
		}
	}
}

func TestWhatIfMatchesRescoring(t *testing.T) {
	a, p := play(t, worstAnswers, nil, RulesSelector{})
	res, _ := ComputeResult("s", a, p, nil)
	if len(res.WhatIf) == 0 {
		t.Fatal("no what-if rows")
	}
	for _, w := range res.WhatIf {
		for _, alt := range w.Alternatives {
			if got := ScoreOf(Prune(with(a, w.QuestionID, alt.OptionID), nil)); got != alt.Score || alt.Delta != got-res.Score {
				t.Fatalf("%s=%s: what-if %d/%+d, rescored %d", w.QuestionID, alt.OptionID, alt.Score, alt.Delta, got)
			}
		}
	}
	// switching to 0–1 training days opens a different branch, so it is not offered
	for _, w := range res.WhatIf {
		for _, alt := range w.Alternatives {
			if w.QuestionID == "training_days" && alt.OptionID == "0_1" {
				t.Fatal("what-if offered an alternative that changes the branch")
			}
		}
	}
}

func TestAIResultChoiceIsValidated(t *testing.T) {
	a, p := play(t, worstAnswers, nil, RulesSelector{})
	rules, _ := ComputeResult("s", a, p, nil)
	ins, sug := insightIDs(a), suggestionIDs(a)

	valid := &ResultChoice{InsightIDs: []string{ins[1], ins[0]}, SuggestionIDs: []string{sug[2], sug[0], sug[1]}}
	got, _ := ComputeResult("s", a, p, valid)
	if got.ChosenBy != ChosenByAI || got.Suggestions[0].ID != sug[2] || got.Insights[0].ID != ins[1] {
		t.Fatalf("valid choice not used: %+v", got.ChosenBy)
	}
	if got.Score != rules.Score {
		t.Fatal("AI choice changed the score")
	}

	bad := []*ResultChoice{
		{InsightIDs: ins[:2], SuggestionIDs: []string{"made_up", sug[0], sug[1]}}, // unknown id
		{InsightIDs: ins[:2], SuggestionIDs: []string{sug[0], sug[0], sug[1]}},    // repeat
		{InsightIDs: ins[:2], SuggestionIDs: sug[:2]},                             // wrong count
		{InsightIDs: nil, SuggestionIDs: sug[:3]},                                 // missing list
		{InsightIDs: []string{"weakest_area", ins[0]}, SuggestionIDs: sug[:3]},    // not applicable
	}
	for i, c := range bad {
		got, _ := ComputeResult("s", a, p, c)
		if got.ChosenBy != ChosenByRules || got.Suggestions[0].ID != rules.Suggestions[0].ID {
			t.Errorf("bad choice %d was accepted", i)
		}
	}
}

func TestBalancedOnlyWhenTrue(t *testing.T) {
	a, p := play(t, bestAnswers, Answers{"sleep_helper": "routine", "focus": "sleep"}, RulesSelector{})
	res, _ := ComputeResult("s", a, p, nil)
	if res.Insights[0].ID != "balanced" {
		t.Fatalf("best answers: insight %s, want balanced", res.Insights[0].ID)
	}
	// stress is the only weak area and no specific connection applies
	weak := with(bestAnswers, "stress_level", "high", "relax", "weekly")
	a, p = play(t, weak, Answers{"stress_source": "home"}, RulesSelector{})
	res, _ = ComputeResult("s", a, p, nil)
	if res.Insights[0].ID != "weakest_area" || !strings.Contains(res.Insights[0].Text, "stres") {
		t.Fatalf("got %s: %s", res.Insights[0].ID, res.Insights[0].Text)
	}
}

// No text the user can see may give medical advice (assignment: no diagnoses, medicines, supplements, doses).
func TestNoMedicalWordsInAnyText(t *testing.T) {
	forbidden := []string{"zdravil", "tablet", "dodat", "suplement", "mg", "odmer", "diagnoz", "melatonin", "kofein", "alkohol"}
	rng := rand.New(rand.NewSource(1))
	for i := 0; i < 2000; i++ {
		base := Answers{}
		for _, q := range questions {
			base[q.ID] = q.Options[rng.Intn(len(q.Options))].ID
		}
		extra := Answers{}
		for _, f := range followUps {
			extra[f.ID] = f.Options[rng.Intn(len(f.Options))].ID
		}
		a, p := play(t, base, extra, RulesSelector{})
		res, _ := ComputeResult("s", a, p, nil)
		var texts []string
		for _, s := range res.Suggestions {
			texts = append(texts, s.Title, s.Body)
		}
		for _, in := range res.Insights {
			texts = append(texts, in.Text)
		}
		for _, txt := range texts {
			low := strings.ToLower(txt)
			for _, w := range forbidden {
				if strings.Contains(low, w) {
					t.Fatalf("forbidden %q in %q", w, txt)
				}
			}
		}
	}
}
