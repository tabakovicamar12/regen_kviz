package service

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"sync"
	"testing"
	"time"

	"github.com/tabakovicamar12/regen-kviz/backend/internal/quiz"
	"github.com/tabakovicamar12/regen-kviz/backend/internal/store"
)

func newService(t *testing.T) *Service {
	t.Helper()
	return &Service{
		Store:     store.NewMemory(),
		FollowUps: quiz.RulesSelector{},
		TTL:       time.Hour,
		Log:       slog.New(slog.NewTextHandler(io.Discard, nil)),
	}
}

// finish answers every question with its first option.
func finish(t *testing.T, s *Service, id string) quiz.QuizState {
	t.Helper()
	ctx := context.Background()
	st, err := s.Get(ctx, id)
	for err == nil && st.Current != nil {
		st, err = s.Answer(ctx, id, st.Current.ID, st.Current.Options[0].ID)
	}
	if err != nil {
		t.Fatal(err)
	}
	return st
}

func code(err error) quiz.ErrorCode {
	var e *quiz.Error
	if errors.As(err, &e) {
		return e.Code
	}
	return ""
}

func TestRefreshResumesSession(t *testing.T) {
	s, ctx := newService(t), context.Background()
	st, _ := s.Create(ctx)
	st, _ = s.Answer(ctx, st.SessionID, "sleep_quality", "tired")
	again, err := s.Get(ctx, st.SessionID)
	if err != nil || again.Current.ID != st.Current.ID || again.Revision != st.Revision {
		t.Fatalf("resume: %+v %v", again, err)
	}
}

func TestDoubleSubmitDoesNotChangeState(t *testing.T) {
	s, ctx := newService(t), context.Background()
	st, _ := s.Create(ctx)
	first, _ := s.Answer(ctx, st.SessionID, "sleep_quality", "tired")
	second, err := s.Answer(ctx, st.SessionID, "sleep_quality", "tired")
	if err != nil || second.Revision != first.Revision || second.Current.ID != first.Current.ID {
		t.Fatalf("second submit changed state: rev %d -> %d, err %v", first.Revision, second.Revision, err)
	}
}

func TestConcurrentAnswersAreNotLost(t *testing.T) {
	s, ctx := newService(t), context.Background()
	st, _ := s.Create(ctx)
	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, _ = s.Answer(ctx, st.SessionID, "sleep_quality", "tired")
		}()
	}
	wg.Wait()
	got, _ := s.Get(ctx, st.SessionID)
	if got.Revision != 1 || got.Answers["sleep_quality"] != "tired" {
		t.Fatalf("revision %d, answers %v", got.Revision, got.Answers)
	}
}

func TestInvalidInputKeepsSession(t *testing.T) {
	s, ctx := newService(t), context.Background()
	st, _ := s.Create(ctx)
	if _, err := s.Answer(ctx, st.SessionID, "sleep_quality", "maybe"); code(err) != quiz.ErrInvalidOption {
		t.Fatalf("err = %v", err)
	}
	if _, err := s.Answer(ctx, st.SessionID, "relax", "daily"); code(err) != quiz.ErrInvalidQuestion {
		t.Fatalf("err = %v", err)
	}
	got, _ := s.Get(ctx, st.SessionID)
	if got.Revision != 0 || len(got.Answers) != 0 {
		t.Fatal("invalid answers changed the session")
	}
}

func TestResultFlow(t *testing.T) {
	s, ctx := newService(t), context.Background()
	st, _ := s.Create(ctx)
	if _, err := s.Result(ctx, st.SessionID); code(err) != quiz.ErrNotFinished {
		t.Fatalf("err = %v, want QUIZ_NOT_FINISHED", err)
	}
	finish(t, s, st.SessionID)
	a, err := s.Result(ctx, st.SessionID)
	if err != nil {
		t.Fatal(err)
	}
	b, _ := s.Result(ctx, st.SessionID)
	if a.Score != b.Score || a.AnswerCode != b.AnswerCode {
		t.Fatal("result is not reproducible")
	}
}

func TestExpiredAndDeletedSessions(t *testing.T) {
	s, ctx := newService(t), context.Background()
	st, _ := s.Create(ctx)
	if err := s.Delete(ctx, st.SessionID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Get(ctx, st.SessionID); code(err) != quiz.ErrSessionNotFound {
		t.Fatalf("deleted: %v", err)
	}
	if err := s.Delete(ctx, st.SessionID); err != nil {
		t.Fatal("second delete should succeed")
	}

	s.Now = func() time.Time { return time.Now().Add(-2 * time.Hour) }
	old, _ := s.Create(ctx)
	if _, err := s.Get(ctx, old.SessionID); code(err) != quiz.ErrSessionNotFound {
		t.Fatalf("expired: %v", err)
	}
}

type countingSelector struct {
	mu    sync.Mutex
	calls int
	pick  int // index into the candidates
}

func (c *countingSelector) Name() string { return quiz.ChosenByAI }

func (c *countingSelector) ChooseFollowUp(_ context.Context, in quiz.SelectorInput) (string, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.calls++
	return in.Candidates[min(c.pick, len(in.Candidates)-1)].ID, nil
}

// The AI is asked once per set of answers; every later session gets the cached choice.
func TestFollowUpChoiceIsCachedAcrossSessions(t *testing.T) {
	s, ctx := newService(t), context.Background()
	sel := &countingSelector{pick: 1}
	s.FollowUps = sel

	var picked []string
	for i := 0; i < 3; i++ {
		st, _ := s.Create(ctx)
		for _, a := range [][2]string{{"sleep_quality", "tired"}, {"sleep_regularity", "no"}, {"sleep_hours", "lt6"}} {
			st, _ = s.Answer(ctx, st.SessionID, a[0], a[1])
		}
		picked = append(picked, st.Current.ID)
		if st.Current.Adaptive == nil || st.Current.Adaptive.ChosenBy != quiz.ChosenByAI {
			t.Fatalf("follow-up not marked as AI choice: %+v", st.Current.Adaptive)
		}
	}
	if picked[0] != picked[1] || picked[1] != picked[2] {
		t.Fatalf("different follow-ups for the same answers: %v", picked)
	}
	if sel.calls != 1 {
		t.Fatalf("selector called %d times, want 1", sel.calls)
	}
}

type failingResults struct{ calls int }

func (f *failingResults) ChooseResult(context.Context, quiz.ResultInput) (quiz.ResultChoice, error) {
	f.calls++
	return quiz.ResultChoice{}, errors.New("unavailable")
}

func TestResultSelectorFailureUsesRules(t *testing.T) {
	s, ctx := newService(t), context.Background()
	fr := &failingResults{}
	s.Results = fr
	st, _ := s.Create(ctx)
	// answers with many applicable suggestions, so there is something to choose
	for _, a := range [][2]string{
		{"sleep_quality", "tired"}, {"sleep_regularity", "no"}, {"sleep_hours", "lt6"}, {"sleep_disruptor", "screen"},
		{"training_days", "6_7"}, {"training_intensity", "hard"}, {"rest_days", "0"},
		{"energy", "1"}, {"soreness", "often"}, {"stress_level", "very"}, {"relax", "rarely"},
	} {
		var err error
		if st, err = s.Answer(ctx, st.SessionID, a[0], a[1]); err != nil {
			t.Fatal(err)
		}
	}
	st = finish(t, s, st.SessionID)
	res, err := s.Result(ctx, st.SessionID)
	if err != nil || res.ChosenBy != quiz.ChosenByRules {
		t.Fatalf("chosenBy %s, err %v", res.ChosenBy, err)
	}
	_, _ = s.Result(ctx, st.SessionID)
	if fr.calls != 1 {
		t.Fatalf("failed choice not cached: %d calls", fr.calls)
	}
}
