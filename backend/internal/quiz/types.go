// Package quiz holds the question bank, the question path and the scoring.
// Everything here is pure and deterministic; the JSON shapes match frontend/src/quiz/types.ts.
package quiz

type AreaID string

const (
	AreaSleep     AreaID = "sleep"
	AreaTraining  AreaID = "training"
	AreaWellbeing AreaID = "wellbeing"
	AreaStress    AreaID = "stress"
)

var Areas = []AreaID{AreaSleep, AreaTraining, AreaWellbeing, AreaStress}

type Option struct {
	ID    string `json:"id"`
	Label string `json:"label"`
	// nil = the answer only drives branching or suggestions.
	Points *int `json:"points"`
}

type Adaptive struct {
	Reason   string `json:"reason"`
	ChosenBy string `json:"chosenBy"`
}

type Question struct {
	ID       string    `json:"id"`
	Area     AreaID    `json:"area"`
	Kind     string    `json:"kind"`
	Text     string    `json:"text"`
	Note     string    `json:"note,omitempty"`
	Options  []Option  `json:"options"`
	Adaptive *Adaptive `json:"adaptive,omitempty"`
}

func (q *Question) option(id string) *Option {
	for i := range q.Options {
		if q.Options[i].ID == id {
			return &q.Options[i]
		}
	}
	return nil
}

// Answers maps questionId -> optionId.
type Answers map[string]string

func (a Answers) clone() Answers {
	out := make(Answers, len(a))
	for k, v := range a {
		out[k] = v
	}
	return out
}

// Pick is the follow-up chosen for a slot. Key fingerprints the answers it was based on,
// so a changed answer invalidates the pick.
type Pick struct {
	QuestionID string `json:"questionId"`
	Key        string `json:"key"`
	ChosenBy   string `json:"chosenBy"`
}

type Picks map[string]Pick

type QuizState struct {
	SessionID    string     `json:"sessionId"`
	Revision     int        `json:"revision"`
	Answers      Answers    `json:"answers"`
	Current      *Question  `json:"current"`
	Position     int        `json:"position"`
	Total        int        `json:"total"`
	AnsweredPath []string   `json:"answeredPath"`
	History      []Question `json:"history"`
}

type AreaScore struct {
	Area  AreaID `json:"area"`
	Label string `json:"label"`
	Score int    `json:"score"`
}

type Because struct {
	QuestionID string `json:"questionId"`
	Question   string `json:"question"`
	Answer     string `json:"answer"`
}

type Suggestion struct {
	ID      string    `json:"id"`
	Title   string    `json:"title"`
	Body    string    `json:"body"`
	Because []Because `json:"because"`
}

type BreakdownItem struct {
	QuestionID string `json:"questionId"`
	Question   string `json:"question"`
	Answer     string `json:"answer"`
	Points     int    `json:"points"`
}

type Adjustment struct {
	Label  string `json:"label"`
	Points int    `json:"points"`
}

type AreaBreakdown struct {
	Area        AreaID          `json:"area"`
	Label       string          `json:"label"`
	Weight      float64         `json:"weight"`
	Score       int             `json:"score"`
	Items       []BreakdownItem `json:"items"`
	Adjustments []Adjustment    `json:"adjustments"`
}

type OptionRef struct {
	OptionID string `json:"optionId"`
	Label    string `json:"label"`
}

type Alternative struct {
	OptionID string `json:"optionId"`
	Label    string `json:"label"`
	Score    int    `json:"score"`
	Delta    int    `json:"delta"`
}

type WhatIf struct {
	QuestionID   string        `json:"questionId"`
	Label        string        `json:"label"`
	Question     string        `json:"question"`
	Current      OptionRef     `json:"current"`
	Alternatives []Alternative `json:"alternatives"`
}

type BasedOn struct {
	QuestionID string `json:"questionId"`
	Label      string `json:"label"`
	Answer     string `json:"answer"`
}

type Insight struct {
	ID      string    `json:"id"`
	Text    string    `json:"text"`
	BasedOn []BasedOn `json:"basedOn"`
}

type QuizResult struct {
	SessionID   string          `json:"sessionId"`
	Score       int             `json:"score"`
	Areas       []AreaScore     `json:"areas"`
	Breakdown   []AreaBreakdown `json:"breakdown"`
	Insights    []Insight       `json:"insights"`
	Suggestions []Suggestion    `json:"suggestions"`
	ChosenBy    string          `json:"chosenBy"`
	WhatIf      []WhatIf        `json:"whatIf"`
	AnswerCode  string          `json:"answerCode"`
}

type ErrorCode string

const (
	ErrSessionNotFound ErrorCode = "SESSION_NOT_FOUND"
	ErrInvalidQuestion ErrorCode = "INVALID_QUESTION"
	ErrInvalidOption   ErrorCode = "INVALID_OPTION"
	ErrStaleRevision   ErrorCode = "STALE_REVISION"
	ErrNotFinished     ErrorCode = "QUIZ_NOT_FINISHED"
)

type Error struct {
	Code    ErrorCode
	Message string
}

func (e *Error) Error() string { return string(e.Code) + ": " + e.Message }

func newErr(code ErrorCode, msg string) *Error { return &Error{Code: code, Message: msg} }
