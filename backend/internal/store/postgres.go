package store

import (
	"context"
	"encoding/json"
	"errors"
	"math/rand/v2"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Postgres stores sessions in Neon (or any PostgreSQL). Same model as DynamoDB:
// one row per session with a version column for optimistic locking.
type Postgres struct {
	db *pgxpool.Pool
}

const schema = `
CREATE TABLE IF NOT EXISTS quiz_sessions (
	id         text PRIMARY KEY,
	data       jsonb NOT NULL,
	version    integer NOT NULL,
	expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS quiz_sessions_expires_at ON quiz_sessions (expires_at);
CREATE TABLE IF NOT EXISTS quiz_choices (
	key   text PRIMARY KEY,
	value text NOT NULL
);`

func NewPostgres(ctx context.Context, url string) (*Postgres, error) {
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, err
	}
	// Neon's pooler runs in transaction mode, where named prepared statements do not work.
	cfg.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeExec
	cfg.MaxConns = 4
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, err
	}
	if _, err := db.Exec(ctx, schema); err != nil {
		db.Close()
		return nil, err
	}
	return &Postgres{db: db}, nil
}

func (p *Postgres) Create(ctx context.Context, s *Session) error {
	data, err := json.Marshal(s)
	if err != nil {
		return err
	}
	tag, err := p.db.Exec(ctx,
		`INSERT INTO quiz_sessions (id, data, version, expires_at) VALUES ($1, $2, 1, $3) ON CONFLICT (id) DO NOTHING`,
		s.ID, string(data), s.ExpiresAt)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrConflict
	}
	s.Version = 1
	// Postgres has no TTL, so expired sessions are swept now and then.
	if rand.IntN(50) == 0 {
		_, _ = p.db.Exec(ctx, `DELETE FROM quiz_sessions WHERE expires_at < now()`)
	}
	return nil
}

func (p *Postgres) Get(ctx context.Context, id string) (*Session, error) {
	var data []byte
	var version int
	err := p.db.QueryRow(ctx,
		`SELECT data, version FROM quiz_sessions WHERE id = $1 AND expires_at > now()`, id).Scan(&data, &version)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	var s Session
	if err := json.Unmarshal(data, &s); err != nil {
		return nil, err
	}
	s.Version = version
	return &s, nil
}

func (p *Postgres) Save(ctx context.Context, s *Session) error {
	data, err := json.Marshal(s)
	if err != nil {
		return err
	}
	tag, err := p.db.Exec(ctx,
		`UPDATE quiz_sessions SET data = $2, version = version + 1 WHERE id = $1 AND version = $3`,
		s.ID, string(data), s.Version)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		if _, err := p.Get(ctx, s.ID); errors.Is(err, ErrNotFound) {
			return ErrNotFound
		}
		return ErrConflict
	}
	s.Version++
	return nil
}

func (p *Postgres) Delete(ctx context.Context, id string) error {
	_, err := p.db.Exec(ctx, `DELETE FROM quiz_sessions WHERE id = $1`, id)
	return err
}

func (p *Postgres) GetChoice(ctx context.Context, key string) (string, bool, error) {
	var v string
	err := p.db.QueryRow(ctx, `SELECT value FROM quiz_choices WHERE key = $1`, key).Scan(&v)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", false, nil
	}
	return v, err == nil, err
}

func (p *Postgres) PutChoice(ctx context.Context, key, value string) (string, error) {
	var stored string
	// The no-op update makes RETURNING give back the existing row when the key is taken.
	err := p.db.QueryRow(ctx,
		`INSERT INTO quiz_choices (key, value) VALUES ($1, $2)
		 ON CONFLICT (key) DO UPDATE SET key = EXCLUDED.key
		 RETURNING value`, key, value).Scan(&stored)
	return stored, err
}
