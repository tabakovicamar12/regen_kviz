package quiz

import (
	"context"
	"testing"
)

// play answers the quiz like a client: base answers from `base`, follow-ups from `extra`
// (or their first option), with follow-ups picked by sel.
func play(t *testing.T, base, extra Answers, sel FollowUpSelector) (Answers, Picks) {
	t.Helper()
	a, p := Answers{}, Picks{}
	for i := 0; i < 30; i++ {
		qid := nextQuestionID(a, p)
		if qid == "" {
			return a, p
		}
		oid, ok := base[qid]
		if !ok {
			oid, ok = extra[qid]
		}
		if !ok {
			oid = questionOf(qid).Options[0].ID
		}
		a, p = mustAnswer(t, a, p, qid, oid, sel)
	}
	t.Fatal("quiz did not finish")
	return nil, nil
}

func mustAnswer(t *testing.T, a Answers, p Picks, qid, oid string, sel FollowUpSelector) (Answers, Picks) {
	t.Helper()
	next, _, err := ApplyAnswer(a, p, qid, oid)
	if err != nil {
		t.Fatalf("answer %s=%s: %v", qid, oid, err)
	}
	return settle(next, p, sel)
}

// settle mirrors service.settle without the cache.
func settle(a Answers, p Picks, sel FollowUpSelector) (Answers, Picks) {
	picks := Picks{}
	for k, v := range p {
		picks[k] = v
	}
	for {
		slot, in, ok := PendingSlot(a, picks)
		if !ok {
			break
		}
		picks[string(slot.ID)] = PickFollowUp(context.Background(), slot.ID, in, sel)
	}
	return Prune(a, picks), picks
}

var (
	bestAnswers = Answers{
		"sleep_quality": "rested", "sleep_regularity": "yes", "sleep_hours": "8plus",
		"training_days": "4_5", "training_intensity": "mixed", "rest_days": "3plus",
		"energy": "4", "soreness": "rarely", "stress_level": "low", "relax": "daily",
	}
	worstAnswers = Answers{
		"sleep_quality": "tired", "sleep_regularity": "no", "sleep_hours": "lt6",
		"training_days": "6_7", "training_intensity": "hard", "rest_days": "0",
		"energy": "1", "soreness": "often", "stress_level": "very", "relax": "rarely",
	}
	inactiveAnswers = Answers{
		"sleep_quality": "sometimes", "sleep_regularity": "mostly", "sleep_hours": "6_7",
		"training_days": "0_1", "training_barrier": "time",
		"energy": "2", "soreness": "rarely", "stress_level": "mild", "relax": "weekly",
	}
)

func with(a Answers, kv ...string) Answers {
	out := a.clone()
	for i := 0; i+1 < len(kv); i += 2 {
		out[kv[i]] = kv[i+1]
	}
	return out
}

func areaScore(parts []AreaBreakdown, area AreaID) int {
	for _, p := range parts {
		if p.Area == area {
			return p.Score
		}
	}
	return -1
}
