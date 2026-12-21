package store

import (
	"context"
	"encoding/json"
	"sync"
	"time"
)

// Memory is used for local development and tests. Sessions are stored as JSON copies,
// so callers can never mutate stored state by accident.
type Memory struct {
	mu       sync.Mutex
	sessions map[string]memItem
	choices  map[string]string
	now      func() time.Time
}

type memItem struct {
	data    []byte
	version int
}

func NewMemory() *Memory {
	return &Memory{sessions: map[string]memItem{}, choices: map[string]string{}, now: time.Now}
}

func (m *Memory) Create(_ context.Context, s *Session) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.sessions[s.ID]; ok {
		return ErrConflict
	}
	data, err := json.Marshal(s)
	if err != nil {
		return err
	}
	s.Version = 1
	m.sessions[s.ID] = memItem{data, s.Version}
	return nil
}

func (m *Memory) Get(_ context.Context, id string) (*Session, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	it, ok := m.sessions[id]
	if !ok {
		return nil, ErrNotFound
	}
	var s Session
	if err := json.Unmarshal(it.data, &s); err != nil {
		return nil, err
	}
	if m.now().After(s.ExpiresAt) {
		delete(m.sessions, id)
		return nil, ErrNotFound
	}
	s.Version = it.version
	return &s, nil
}

func (m *Memory) Save(_ context.Context, s *Session) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	it, ok := m.sessions[s.ID]
	if !ok {
		return ErrNotFound
	}
	if it.version != s.Version {
		return ErrConflict
	}
	data, err := json.Marshal(s)
	if err != nil {
		return err
	}
	s.Version++
	m.sessions[s.ID] = memItem{data, s.Version}
	return nil
}

func (m *Memory) Delete(_ context.Context, id string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.sessions, id)
	return nil
}

func (m *Memory) GetChoice(_ context.Context, key string) (string, bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	v, ok := m.choices[key]
	return v, ok, nil
}

func (m *Memory) PutChoice(_ context.Context, key, value string) (string, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if v, ok := m.choices[key]; ok {
		return v, nil
	}
	m.choices[key] = value
	return value, nil
}
