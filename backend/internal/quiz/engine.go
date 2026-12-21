package quiz

import "fmt"

// The question path. Same answers and picks always give the same path:
//  - base questions in fixed order, branching with showIf
//  - after a slot's anchor question, the follow-up picked for that slot

func basePath(a Answers) []string {
	var out []string
	for _, q := range questions {
		if q.showIf == nil || q.showIf(a) {
			out = append(out, q.ID)
		}
	}
	return out
}

// slotInputs returns the answers a slot depends on: base questions up to and including
// its anchor. ok=false while the slot has not been reached.
func slotInputs(s Slot, a Answers) (Answers, bool) {
	in := Answers{}
	for _, id := range basePath(a) {
		v, answered := a[id]
		if !answered {
			return nil, false
		}
		in[id] = v
		if id == s.After {
			return in, true
		}
	}
	return nil, false
}

// validPick returns the slot's follow-up while the answers it was based on are unchanged.
func validPick(s Slot, a Answers, p Picks) string {
	in, ok := slotInputs(s, a)
	pick, has := p[string(s.ID)]
	if !ok || !has || pick.Key != SlotKey(s.ID, in) {
		return ""
	}
	return pick.QuestionID
}

func slotAfter(qid string) (Slot, bool) {
	for _, s := range Slots {
		if s.After == qid {
			return s, true
		}
	}
	return Slot{}, false
}

func VisiblePath(a Answers, p Picks) []string {
	var out []string
	for _, id := range basePath(a) {
		out = append(out, id)
		if s, ok := slotAfter(id); ok {
			if f := validPick(s, a, p); f != "" {
				out = append(out, f)
			}
		}
	}
	return out
}

// PendingSlot is the first reached slot without a valid pick. The server must pick
// a follow-up for it before the path can continue.
func PendingSlot(a Answers, p Picks) (Slot, Answers, bool) {
	for _, s := range Slots {
		in, ok := slotInputs(s, a)
		if !ok {
			return Slot{}, nil, false
		}
		if validPick(s, a, p) == "" {
			return s, in, true
		}
	}
	return Slot{}, nil, false
}

// Prune drops answers to questions that are no longer on the path.
func Prune(a Answers, p Picks) Answers {
	for {
		path := VisiblePath(a, p)
		out := Answers{}
		for qid, oid := range a {
			if contains(path, qid) {
				out[qid] = oid
			}
		}
		// removing an answer can hide further questions, so repeat until stable
		if len(out) == len(a) {
			return out
		}
		a = out
	}
}

// estimatedTotal assumes the more common branch (regular training) until it is answered.
func estimatedTotal(a Answers) int {
	est := Answers{"training_days": "2_3"}
	for k, v := range a {
		est[k] = v
	}
	return len(basePath(est)) + len(Slots)
}

func nextQuestionID(a Answers, p Picks) string {
	for _, id := range VisiblePath(a, p) {
		if _, ok := a[id]; !ok {
			return id
		}
	}
	return ""
}

func baseComplete(a Answers) bool {
	for _, id := range basePath(a) {
		if _, ok := a[id]; !ok {
			return false
		}
	}
	return true
}

func IsComplete(a Answers, p Picks) bool {
	_, _, pending := PendingSlot(a, p)
	return nextQuestionID(a, p) == "" && !pending
}

// ValidateAnswer checks that the question exists, is on the current path, comes no later
// than the first unanswered question, and that the option belongs to it.
func ValidateAnswer(a Answers, p Picks, qid, oid string) error {
	q := questionOf(qid)
	if q == nil {
		return newErr(ErrInvalidQuestion, "Neznano vprašanje: "+qid)
	}
	path := VisiblePath(a, p)
	pos := indexOf(path, qid)
	if pos < 0 {
		return newErr(ErrInvalidQuestion, fmt.Sprintf("Vprašanje %s ni na trenutni poti.", qid))
	}
	if first := nextQuestionID(a, p); first != "" && pos > indexOf(path, first) {
		return newErr(ErrInvalidQuestion, fmt.Sprintf("Najprej odgovori na %s.", first))
	}
	if q.option(oid) == nil {
		return newErr(ErrInvalidOption, fmt.Sprintf("Neveljaven odgovor %q za %s.", oid, qid))
	}
	return nil
}

// ApplyAnswer returns the new answers, not yet pruned: the caller re-picks changed slots
// first, so a follow-up that is picked again keeps its answer. changed=false means the
// same answer was sent again (idempotent).
func ApplyAnswer(a Answers, p Picks, qid, oid string) (next Answers, changed bool, err error) {
	if err := ValidateAnswer(a, p, qid, oid); err != nil {
		return a, false, err
	}
	if a[qid] == oid {
		return a, false, nil
	}
	next = a.clone()
	next[qid] = oid
	return next, true, nil
}

func indexOf(list []string, s string) int {
	for i, v := range list {
		if v == s {
			return i
		}
	}
	return -1
}

// clientQuestion strips internal rules; follow-ups carry the "why this question" line.
func clientQuestion(id string, a Answers, p Picks) Question {
	f, ok := followUpByID[id]
	if !ok {
		return questionByID[id].Question
	}
	chosenBy := ChosenByRules
	for _, pick := range p {
		if pick.QuestionID == id {
			chosenBy = pick.ChosenBy
		}
	}
	q := f.Question
	q.Adaptive = &Adaptive{Reason: reasonFor(f, a), ChosenBy: chosenBy}
	return q
}

func BuildState(sessionID string, revision int, a Answers, p Picks) QuizState {
	path := VisiblePath(a, p)
	next := nextQuestionID(a, p)
	answered := []string{}
	history := []Question{}
	for _, id := range path {
		if _, ok := a[id]; ok {
			answered = append(answered, id)
			history = append(history, clientQuestion(id, a, p))
		}
	}
	s := QuizState{
		SessionID:    sessionID,
		Revision:     revision,
		Answers:      a,
		AnsweredPath: answered,
		History:      history,
		Position:     len(path),
		Total:        len(path),
	}
	if s.Answers == nil {
		s.Answers = Answers{}
	}
	if next != "" {
		q := clientQuestion(next, a, p)
		s.Current = &q
		s.Position = indexOf(path, next) + 1
		s.Total = max(estimatedTotal(a), len(path))
	}
	return s
}
