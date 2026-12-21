package quiz

import (
	"context"
	"sort"
	"strings"
	"time"
)

const (
	ChosenByAI    = "ai"
	ChosenByRules = "rules"
)

// FollowUpSelector picks one follow-up from the candidates the rules allow.
// The rules selector takes the first candidate; the AI selector lives in internal/ai.
type FollowUpSelector interface {
	Name() string
	ChooseFollowUp(ctx context.Context, in SelectorInput) (string, error)
}

// ResultSelector picks which library insights and suggestions to show and in which order.
// It never writes text.
type ResultSelector interface {
	ChooseResult(ctx context.Context, in ResultInput) (ResultChoice, error)
}

type AnswerText struct {
	Question string `json:"question"`
	Answer   string `json:"answer"`
}

type Candidate struct {
	ID      string `json:"id"`
	Text    string `json:"text"`
	Purpose string `json:"purpose,omitempty"`
}

// SelectorInput is everything the AI sees: chosen answer labels and candidates.
// No session id, no timestamps, no free text.
type SelectorInput struct {
	Slot       SlotID       `json:"slot"`
	Answers    []AnswerText `json:"answers"`
	Candidates []Candidate  `json:"candidates"`
}

type ResultInput struct {
	Answers     []AnswerText `json:"answers"`
	Insights    []Candidate  `json:"insights"`
	Suggestions []Candidate  `json:"suggestions"`
	Want        struct {
		Insights    int `json:"insights"`
		Suggestions int `json:"suggestions"`
	} `json:"want"`
}

type ResultChoice struct {
	InsightIDs    []string `json:"insightIds"`
	SuggestionIDs []string `json:"suggestionIds"`
}

type RulesSelector struct{}

func (RulesSelector) Name() string { return ChosenByRules }

func (RulesSelector) ChooseFollowUp(_ context.Context, in SelectorInput) (string, error) {
	return in.Candidates[0].ID, nil
}

const FollowUpTimeout = 2500 * time.Millisecond

// canonical is the sorted "k=v&k=v" form of the answers; same answers -> same string.
func canonical(a Answers) string {
	keys := make([]string, 0, len(a))
	for k := range a {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	parts := make([]string, len(keys))
	for i, k := range keys {
		parts[i] = k + "=" + a[k]
	}
	return strings.Join(parts, "&")
}

func SlotKey(slot SlotID, a Answers) string { return string(slot) + ":" + canonical(a) }

// ResultKey identifies the answers a result choice was made for.
func ResultKey(a Answers) string { return "result:" + canonical(a) }

func answerTexts(a Answers) []AnswerText {
	var out []AnswerText
	for _, q := range questions {
		if oid, ok := a[q.ID]; ok {
			if o := q.option(oid); o != nil {
				out = append(out, AnswerText{Question: q.Text, Answer: o.Label})
			}
		}
	}
	return out
}

// PickFollowUp asks the selector, validates its answer and falls back to the rules.
// It never fails: an error, a timeout or an unknown id all mean the rules choice.
func PickFollowUp(ctx context.Context, slot SlotID, a Answers, sel FollowUpSelector) Pick {
	list := Candidates(slot, a)
	key := SlotKey(slot, a)
	fallback := Pick{QuestionID: list[0].ID, Key: key, ChosenBy: ChosenByRules}
	if sel == nil || sel.Name() == ChosenByRules || len(list) == 1 {
		return fallback
	}
	in := SelectorInput{Slot: slot, Answers: answerTexts(a)}
	for _, f := range list {
		in.Candidates = append(in.Candidates, Candidate{ID: f.ID, Text: f.Text, Purpose: f.purpose})
	}
	ctx, cancel := context.WithTimeout(ctx, FollowUpTimeout)
	defer cancel()
	id, err := sel.ChooseFollowUp(ctx, in)
	if err != nil {
		return fallback
	}
	for _, f := range list {
		if f.ID == id {
			return Pick{QuestionID: id, Key: key, ChosenBy: ChosenByAI}
		}
	}
	return fallback
}

// ValidSubset accepts ids only if they are known, unique and exactly the expected count.
func ValidSubset(ids []string, allowed []string, count int) []string {
	if count > len(allowed) {
		count = len(allowed)
	}
	if ids == nil || len(ids) != count {
		return nil
	}
	seen := make(map[string]bool, len(ids))
	for _, id := range ids {
		if seen[id] || !contains(allowed, id) {
			return nil
		}
		seen[id] = true
	}
	return ids
}

func contains(list []string, s string) bool {
	for _, v := range list {
		if v == s {
			return true
		}
	}
	return false
}
