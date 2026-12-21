package quiz

import (
	"context"
	"errors"
	"slices"
	"testing"
	"time"
)

func TestBranchByTrainingDays(t *testing.T) {
	regular := basePath(Answers{"training_days": "2_3"})
	inactive := basePath(Answers{"training_days": "0_1"})
	if !slices.Contains(regular, "training_intensity") || !slices.Contains(regular, "rest_days") || slices.Contains(regular, "training_barrier") {
		t.Fatalf("regular path: %v", regular)
	}
	if !slices.Contains(inactive, "training_barrier") || slices.Contains(inactive, "rest_days") {
		t.Fatalf("inactive path: %v", inactive)
	}
}

func TestQuizLengthWithinLimits(t *testing.T) {
	for name, base := range map[string]Answers{"best": bestAnswers, "worst": worstAnswers, "inactive": inactiveAnswers} {
		a, p := play(t, base, nil, RulesSelector{})
		if n := len(VisiblePath(a, p)); n < 8 || n > 12 {
			t.Errorf("%s: %d questions, want 8–12", name, n)
		}
		if !IsComplete(a, p) {
			t.Errorf("%s: not complete", name)
		}
	}
}

func TestChangingBranchPrunesOldAnswers(t *testing.T) {
	a, p := play(t, worstAnswers, nil, RulesSelector{})
	a, p = mustAnswer(t, a, p, "training_days", "0_1", RulesSelector{})
	for _, gone := range []string{"training_intensity", "rest_days"} {
		if _, ok := a[gone]; ok {
			t.Fatalf("%s should be removed after switching to 0–1 days", gone)
		}
	}
	if next := nextQuestionID(a, p); next != "training_barrier" {
		t.Fatalf("next = %s, want training_barrier", next)
	}
}

func TestFollowUpDependsOnAnswers(t *testing.T) {
	short, _ := play(t, worstAnswers, nil, RulesSelector{})
	if _, ok := short["sleep_disruptor"]; !ok {
		t.Fatal("short sleep should get sleep_disruptor")
	}
	good, _ := play(t, bestAnswers, nil, RulesSelector{})
	if _, ok := good["sleep_helper"]; !ok {
		t.Fatal("good sleep should get sleep_helper")
	}
	inactive, _ := play(t, inactiveAnswers, nil, RulesSelector{})
	if _, ok := inactive["movement_pref"]; !ok {
		t.Fatal("little movement should get movement_pref")
	}
}

func TestRejectsInvalidAnswers(t *testing.T) {
	a, p := Answers{"sleep_quality": "tired"}, Picks{}
	cases := []struct {
		qid, oid string
		code     ErrorCode
	}{
		{"nope", "x", ErrInvalidQuestion},
		{"sleep_quality", "great", ErrInvalidOption},
		{"rest_days", "0", ErrInvalidQuestion},           // not reached yet
		{"training_barrier", "time", ErrInvalidQuestion}, // not on the path
		{"stress_source", "work", ErrInvalidQuestion},    // follow-up that was not picked
	}
	for _, c := range cases {
		_, _, err := ApplyAnswer(a, p, c.qid, c.oid)
		var e *Error
		if !errors.As(err, &e) || e.Code != c.code {
			t.Errorf("%s=%s: err %v, want %s", c.qid, c.oid, err, c.code)
		}
	}
}

func TestSameAnswerIsIdempotent(t *testing.T) {
	a, p := play(t, worstAnswers, nil, RulesSelector{})
	next, changed, err := ApplyAnswer(a, p, "energy", a["energy"])
	if err != nil || changed || len(next) != len(a) {
		t.Fatalf("repeat answer: changed=%v err=%v", changed, err)
	}
}

func TestSlotKeyIsStable(t *testing.T) {
	x := Answers{"sleep_hours": "6_7", "sleep_quality": "tired", "sleep_regularity": "no"}
	y := Answers{"sleep_regularity": "no", "sleep_quality": "tired", "sleep_hours": "6_7"}
	if SlotKey(SlotSleep, x) != SlotKey(SlotSleep, y) {
		t.Fatal("key depends on map order")
	}
	if SlotKey(SlotSleep, x) == SlotKey(SlotSleep, with(x, "sleep_hours", "lt6")) {
		t.Fatal("different answers gave the same key")
	}
}

func TestChangedAnswerRepicksAndKeepsSameFollowUp(t *testing.T) {
	a, p := play(t, worstAnswers, Answers{"sleep_disruptor": "screen"}, RulesSelector{})
	// still short sleep: sleep_disruptor is picked again and its answer stays
	a2, p2 := mustAnswer(t, a, p, "sleep_hours", "6_7", RulesSelector{})
	if p2["sleep"].Key == p["sleep"].Key || p2["sleep"].QuestionID != "sleep_disruptor" || a2["sleep_disruptor"] != "screen" {
		t.Fatalf("pick %+v, answer %q", p2["sleep"], a2["sleep_disruptor"])
	}
	// enough sleep and rested: another follow-up, so the old answer is dropped
	a3, p3 := mustAnswer(t, a2, p2, "sleep_quality", "rested", RulesSelector{})
	a3, p3 = mustAnswer(t, a3, p3, "sleep_hours", "8plus", RulesSelector{})
	if p3["sleep"].QuestionID == "sleep_disruptor" {
		t.Fatal("sleep_disruptor is not eligible any more")
	}
	if _, ok := a3["sleep_disruptor"]; ok {
		t.Fatal("answer to the old follow-up was kept")
	}
}

type fakeSelector struct {
	id    string
	err   error
	delay time.Duration
	seen  *SelectorInput
}

func (f *fakeSelector) Name() string { return ChosenByAI }

func (f *fakeSelector) ChooseFollowUp(ctx context.Context, in SelectorInput) (string, error) {
	if f.seen != nil {
		*f.seen = in
	}
	select {
	case <-time.After(f.delay):
		return f.id, f.err
	case <-ctx.Done():
		return "", ctx.Err()
	}
}

func TestAISelectorFallsBackToRules(t *testing.T) {
	in := Answers{"sleep_quality": "tired", "sleep_regularity": "no", "sleep_hours": "lt6"}
	rules := Candidates(SlotSleep, in)[0].ID

	cases := map[string]*fakeSelector{
		"unknown id":      {id: "made_up"},
		"not a candidate": {id: "focus"},
		"error":           {err: errors.New("throttled")},
		"timeout":         {id: "naps", delay: FollowUpTimeout + time.Second},
	}
	for name, sel := range cases {
		if name == "timeout" && testing.Short() {
			continue
		}
		got := PickFollowUp(context.Background(), SlotSleep, in, sel)
		if got.QuestionID != rules || got.ChosenBy != ChosenByRules {
			t.Errorf("%s: got %+v, want rules pick %s", name, got, rules)
		}
	}

	var seen SelectorInput
	got := PickFollowUp(context.Background(), SlotSleep, in, &fakeSelector{id: "naps", seen: &seen})
	if got.QuestionID != "naps" || got.ChosenBy != ChosenByAI {
		t.Fatalf("valid AI choice not used: %+v", got)
	}
	for _, c := range seen.Candidates {
		if !slices.ContainsFunc(Candidates(SlotSleep, in), func(f *followUpDef) bool { return f.ID == c.ID }) {
			t.Fatalf("AI was offered %s, which the rules do not allow", c.ID)
		}
	}
}

func TestReasonIsBuiltFromAnswers(t *testing.T) {
	f := followUpByID["sleep_disruptor"]
	got := reasonFor(f, Answers{"sleep_hours": "6_7", "sleep_quality": "sometimes"})
	if got != "Ker spiš 6–7 ur in se včasih zbudiš utrujeno." {
		t.Fatalf("reason = %q", got)
	}
}
