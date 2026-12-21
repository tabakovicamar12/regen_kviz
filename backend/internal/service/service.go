// Package service runs the quiz use cases on top of a store: sessions, answers and results.
package service

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log/slog"
	"time"

	"github.com/tabakovicamar12/regen-kviz/backend/internal/quiz"
	"github.com/tabakovicamar12/regen-kviz/backend/internal/store"
)

// choiceVersion is part of every cache key; bump it when the question or suggestion bank changes.
const choiceVersion = "v1:"

const (
	resultTimeout = 4 * time.Second
	saveAttempts  = 3
)

type Service struct {
	Store     store.Store
	FollowUps quiz.FollowUpSelector // nil = rules only
	Results   quiz.ResultSelector   // nil = rules only
	TTL       time.Duration
	Log       *slog.Logger
	Now       func() time.Time
}

func (s *Service) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

func notFound() error {
	return &quiz.Error{Code: quiz.ErrSessionNotFound, Message: "Seja ne obstaja ali je potekla."}
}

func (s *Service) load(ctx context.Context, id string) (*store.Session, error) {
	sess, err := s.Store.Get(ctx, id)
	if errors.Is(err, store.ErrNotFound) {
		return nil, notFound()
	}
	return sess, err
}

func newID() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b) // crypto/rand.Read never fails on supported platforms
	return hex.EncodeToString(b)
}

func (s *Service) Create(ctx context.Context) (quiz.QuizState, error) {
	now := s.now()
	sess := &store.Session{ID: newID(), Answers: quiz.Answers{}, Picks: quiz.Picks{}, CreatedAt: now, ExpiresAt: now.Add(s.TTL)}
	if err := s.Store.Create(ctx, sess); err != nil {
		return quiz.QuizState{}, err
	}
	return quiz.BuildState(sess.ID, sess.Revision, sess.Answers, sess.Picks), nil
}

func (s *Service) Get(ctx context.Context, id string) (quiz.QuizState, error) {
	sess, err := s.load(ctx, id)
	if err != nil {
		return quiz.QuizState{}, err
	}
	// A previous request may have stopped between saving an answer and picking a follow-up.
	if _, _, pending := quiz.PendingSlot(sess.Answers, sess.Picks); pending {
		s.settle(ctx, sess)
		if err := s.Store.Save(ctx, sess); errors.Is(err, store.ErrConflict) {
			return s.Get(ctx, id)
		} else if err != nil {
			return quiz.QuizState{}, err
		}
	}
	return quiz.BuildState(sess.ID, sess.Revision, sess.Answers, sess.Picks), nil
}

// Answer is idempotent: sending the same answer again returns the same state without a write.
// Concurrent writes to one session are detected by the store and retried on fresh data.
func (s *Service) Answer(ctx context.Context, id, questionID, optionID string) (quiz.QuizState, error) {
	for attempt := 0; attempt < saveAttempts; attempt++ {
		sess, err := s.load(ctx, id)
		if err != nil {
			return quiz.QuizState{}, err
		}
		next, changed, err := quiz.ApplyAnswer(sess.Answers, sess.Picks, questionID, optionID)
		if err != nil {
			return quiz.QuizState{}, err
		}
		if !changed {
			return quiz.BuildState(sess.ID, sess.Revision, sess.Answers, sess.Picks), nil
		}
		sess.Answers = next
		s.settle(ctx, sess)
		sess.Revision++
		err = s.Store.Save(ctx, sess)
		if errors.Is(err, store.ErrConflict) {
			continue
		}
		if err != nil {
			return quiz.QuizState{}, err
		}
		return quiz.BuildState(sess.ID, sess.Revision, sess.Answers, sess.Picks), nil
	}
	return quiz.QuizState{}, &quiz.Error{Code: quiz.ErrStaleRevision, Message: "Seja se je medtem spremenila. Poskusi znova."}
}

// settle picks follow-ups for every reached slot whose inputs changed, then prunes
// answers that are no longer on the path.
func (s *Service) settle(ctx context.Context, sess *store.Session) {
	for {
		slot, inputs, pending := quiz.PendingSlot(sess.Answers, sess.Picks)
		if !pending {
			break
		}
		sess.Picks[string(slot.ID)] = s.cachedPick(ctx, slot.ID, inputs)
	}
	sess.Answers = quiz.Prune(sess.Answers, sess.Picks)
}

// cachedPick makes the follow-up reproducible: the same answers get the same question in
// every session, even when the AI chose it. The first stored choice wins.
func (s *Service) cachedPick(ctx context.Context, slot quiz.SlotID, inputs quiz.Answers) quiz.Pick {
	key := choiceVersion + quiz.SlotKey(slot, inputs)
	var p quiz.Pick
	if raw, ok, err := s.Store.GetChoice(ctx, key); err == nil && ok && json.Unmarshal([]byte(raw), &p) == nil {
		return p
	}
	p = quiz.PickFollowUp(ctx, slot, inputs, s.FollowUps)
	raw, _ := json.Marshal(p)
	stored, err := s.Store.PutChoice(ctx, key, string(raw))
	if err != nil {
		s.Log.Warn("choice cache write failed", "err", err)
		return p
	}
	var winner quiz.Pick
	if json.Unmarshal([]byte(stored), &winner) == nil {
		return winner
	}
	return p
}

func (s *Service) Result(ctx context.Context, id string) (*quiz.QuizResult, error) {
	sess, err := s.load(ctx, id)
	if err != nil {
		return nil, err
	}
	if !quiz.IsComplete(sess.Answers, sess.Picks) {
		return quiz.ComputeResult(sess.ID, sess.Answers, sess.Picks, nil) // returns QUIZ_NOT_FINISHED
	}
	return quiz.ComputeResult(sess.ID, sess.Answers, sess.Picks, s.resultChoice(ctx, sess.Answers))
}

// resultChoice asks the AI which library items to show, once per set of answers.
// A failed call is cached as an empty choice, which means the rules order.
func (s *Service) resultChoice(ctx context.Context, a quiz.Answers) *quiz.ResultChoice {
	if s.Results == nil {
		return nil
	}
	in := quiz.ResultChoices(a)
	if len(in.Insights) <= in.Want.Insights && len(in.Suggestions) <= in.Want.Suggestions {
		return nil // nothing to choose
	}
	key := choiceVersion + quiz.ResultKey(a)
	var c quiz.ResultChoice
	if raw, ok, err := s.Store.GetChoice(ctx, key); err == nil && ok && json.Unmarshal([]byte(raw), &c) == nil {
		return &c
	}
	cctx, cancel := context.WithTimeout(ctx, resultTimeout)
	defer cancel()
	c, err := s.Results.ChooseResult(cctx, in)
	if err != nil {
		s.Log.Warn("result selector failed, using rules", "err", err)
		c = quiz.ResultChoice{}
	}
	raw, _ := json.Marshal(c)
	if stored, err := s.Store.PutChoice(ctx, key, string(raw)); err == nil {
		_ = json.Unmarshal([]byte(stored), &c)
	}
	return &c
}

func (s *Service) Delete(ctx context.Context, id string) error {
	return s.Store.Delete(ctx, id)
}
