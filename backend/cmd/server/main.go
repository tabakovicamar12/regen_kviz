// HTTP server for local development and for Vercel (Go preset, listens on PORT).
//
//	go run ./cmd/server            in-memory storage, http://localhost:8080
//
// With DATABASE_URL (set by the Neon integration on Vercel) sessions are stored in Postgres.
package main

import (
	"context"
	"log/slog"
	"net/http"
	"os"

	"github.com/tabakovicamar12/regen-kviz/backend/internal/api"
	"github.com/tabakovicamar12/regen-kviz/backend/internal/config"
	"github.com/tabakovicamar12/regen-kviz/backend/internal/store"
)

func main() {
	log := slog.New(slog.NewJSONHandler(os.Stdout, nil))

	ctx := context.Background()
	var st store.Store = store.NewMemory()
	if url := firstEnv("DATABASE_URL", "POSTGRES_URL"); url != "" {
		pg, err := store.NewPostgres(ctx, url)
		if err != nil {
			log.Error("database", "err", err)
			os.Exit(1)
		}
		st = pg
		log.Info("storage: postgres")
	} else {
		log.Warn("storage: in memory, sessions are lost on restart")
	}

	svc, err := config.Service(ctx, st, log)
	if err != nil {
		log.Error("service setup", "err", err)
		os.Exit(1)
	}
	addr := ":" + firstEnv("PORT")
	if addr == ":" {
		addr = ":8080"
	}
	log.Info("listening", "addr", addr)
	if err := http.ListenAndServe(addr, cors(api.New(svc, log), firstEnv("ALLOWED_ORIGIN"))); err != nil {
		log.Error("server stopped", "err", err)
		os.Exit(1)
	}
}

func firstEnv(keys ...string) string {
	for _, k := range keys {
		if v := os.Getenv(k); v != "" {
			return v
		}
	}
	return ""
}

// On AWS, API Gateway handles CORS (template.yaml); here the server does it.
func cors(next http.Handler, origin string) http.Handler {
	if origin == "" {
		origin = "*"
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", origin)
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		w.Header().Set("Access-Control-Max-Age", "600")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}
