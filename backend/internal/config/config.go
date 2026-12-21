// Package config wires the service from environment variables.
package config

import (
	"context"
	"log/slog"
	"os"
	"strconv"
	"time"

	"github.com/tabakovicamar12/regen-kviz/backend/internal/ai"
	"github.com/tabakovicamar12/regen-kviz/backend/internal/quiz"
	"github.com/tabakovicamar12/regen-kviz/backend/internal/service"
	"github.com/tabakovicamar12/regen-kviz/backend/internal/store"
)

func env(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

// Service builds the service around st. AI_SELECTOR=bedrock turns on Claude on Bedrock;
// anything else keeps the deterministic rules.
func Service(ctx context.Context, st store.Store, log *slog.Logger) (*service.Service, error) {
	hours, err := strconv.Atoi(env("SESSION_TTL_HOURS", "48"))
	if err != nil || hours <= 0 {
		hours = 48
	}
	svc := &service.Service{Store: st, TTL: time.Duration(hours) * time.Hour, Log: log, FollowUps: quiz.RulesSelector{}}

	if env("AI_SELECTOR", "off") == "bedrock" {
		sel, err := ai.New(ctx, env("BEDROCK_REGION", "eu-central-1"), env("BEDROCK_MODEL", "anthropic.claude-opus-5-5"))
		if err != nil {
			return nil, err
		}
		svc.FollowUps, svc.Results = sel, sel
	}
	log.Info("service ready", "aiSelector", svc.FollowUps.Name(), "sessionTTLHours", hours)
	return svc, nil
}
