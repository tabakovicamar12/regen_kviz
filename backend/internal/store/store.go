// Package store keeps quiz sessions and the cached selector choices.
package store

import (
	"context"
	"errors"
	"time"

	"github.com/tabakovicamar12/regen-kviz/backend/internal/quiz"
)

var (
	ErrNotFound = errors.New("not found")
	// ErrConflict: the session changed since it was read (optimistic locking).
	ErrConflict = errors.New("conflict")
)

type Session struct {
	ID        string       `json:"id"`
	Revision  int          `json:"revision"` // bumped on every accepted answer, returned to the client
	Answers   quiz.Answers `json:"answers"`
	Picks     quiz.Picks   `json:"picks"`
	CreatedAt time.Time    `json:"createdAt"`
	ExpiresAt time.Time    `json:"expiresAt"`
	// Version is the storage lock, bumped on every write (also when only picks change).
	Version int `json:"-"`
}

type Store interface {
	Create(ctx context.Context, s *Session) error
	Get(ctx context.Context, id string) (*Session, error)
	// Save writes s only if the stored version still equals s.Version, then increments s.Version.
	Save(ctx context.Context, s *Session) error
	Delete(ctx context.Context, id string) error

	GetChoice(ctx context.Context, key string) (string, bool, error)
	// PutChoice stores value unless the key exists and returns the value that is stored,
	// so concurrent requests for the same answers end up with the same choice.
	PutChoice(ctx context.Context, key, value string) (string, error)
}
