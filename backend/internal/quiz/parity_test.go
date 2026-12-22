package quiz

import (
	"encoding/json"
	"flag"
	"fmt"
	"math/rand"
	"os"
	"reflect"
	"testing"
)

var update = flag.Bool("update", false, "rewrite testdata/parity.json")

const parityFile = "testdata/parity.json"

// parityCase is one finished quiz. The frontend test (frontend/src/quiz/parity.test.ts) replays
// the same file, so the Go rules and the TypeScript mock cannot drift apart unnoticed.
type parityCase struct {
	Answers     [][2]string    `json:"answers"` // question, option; in the order they were asked
	Score       int            `json:"score"`
	Areas       map[string]int `json:"areas"`
	Insights    []string       `json:"insights"`
	Suggestions []string       `json:"suggestions"`
	WhatIf      []string       `json:"whatIf"`
	AnswerCode  string         `json:"answerCode"`
}

// replay plays one quiz; option returns the answer to the i-th question.
func replay(t *testing.T, option func(i int, qid string) string) parityCase {
	t.Helper()
	a, p := Answers{}, Picks{}
	c := parityCase{Areas: map[string]int{}, Insights: []string{}, Suggestions: []string{}, WhatIf: []string{}}
	for i := 0; ; i++ {
		qid := nextQuestionID(a, p)
		if qid == "" {
			break
		}
		oid := option(i, qid)
		c.Answers = append(c.Answers, [2]string{qid, oid})
		a, p = mustAnswer(t, a, p, qid, oid, RulesSelector{})
	}
	r, err := ComputeResult("parity", a, p, nil)
	if err != nil {
		t.Fatal(err)
	}
	c.Score, c.AnswerCode = r.Score, r.AnswerCode
	for _, x := range r.Areas {
		c.Areas[string(x.Area)] = x.Score
	}
	for _, x := range r.Insights {
		c.Insights = append(c.Insights, x.ID)
	}
	for _, x := range r.Suggestions {
		c.Suggestions = append(c.Suggestions, x.ID)
	}
	for _, w := range r.WhatIf {
		for _, alt := range w.Alternatives {
			c.WhatIf = append(c.WhatIf, fmt.Sprintf("%s=%s:%d", w.QuestionID, alt.OptionID, alt.Score))
		}
	}
	return c
}

func TestParityCases(t *testing.T) {
	if *update {
		rnd := rand.New(rand.NewSource(1))
		var cases []parityCase
		for range 150 {
			cases = append(cases, replay(t, func(_ int, qid string) string {
				opts := questionOf(qid).Options
				return opts[rnd.Intn(len(opts))].ID
			}))
		}
		raw, err := json.Marshal(cases)
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(parityFile, append(raw, '\n'), 0o644); err != nil {
			t.Fatal(err)
		}
	}

	raw, err := os.ReadFile(parityFile)
	if err != nil {
		t.Fatal(err)
	}
	var cases []parityCase
	if err := json.Unmarshal(raw, &cases); err != nil {
		t.Fatal(err)
	}
	for n, want := range cases {
		got := replay(t, func(i int, qid string) string {
			if i >= len(want.Answers) || want.Answers[i][0] != qid {
				t.Fatalf("case %d: question %d is %s, the file expects another one", n, i+1, qid)
			}
			return want.Answers[i][1]
		})
		if !reflect.DeepEqual(got, want) {
			t.Fatalf("case %d:\n got %+v\nwant %+v", n, got, want)
		}
	}
}
