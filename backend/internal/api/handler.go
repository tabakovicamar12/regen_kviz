// Package api exposes the service over HTTP. The same http.Handler runs locally and in Lambda.
//
//	POST   /sessions                          new anonymous session
//	GET    /sessions/{id}                     resume (page refresh)
//	PUT    /sessions/{id}/answers/{questionId} {"optionId": "..."}, idempotent
//	GET    /sessions/{id}/result              409 until the quiz is finished
//	DELETE /sessions/{id}                     erase the session, idempotent
//	GET    /                                  Swagger UI (spec in openapi.yaml)
package api

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"regexp"

	"github.com/tabakovicamar12/regen-kviz/backend/internal/quiz"
	"github.com/tabakovicamar12/regen-kviz/backend/internal/service"
)

var (
	sessionIDPattern = regexp.MustCompile(`^[0-9a-f]{32}$`)
	idPattern        = regexp.MustCompile(`^[a-z0-9_]{1,40}$`)
)

const maxBody = 1 << 10

type handler struct {
	svc *service.Service
	log *slog.Logger
}

func New(svc *service.Service, log *slog.Logger) http.Handler {
	h := &handler{svc: svc, log: log}
	mux := http.NewServeMux()
	mux.HandleFunc("POST /sessions", h.create)
	mux.HandleFunc("GET /sessions/{id}", h.withSession(h.get))
	mux.HandleFunc("DELETE /sessions/{id}", h.withSession(h.delete))
	mux.HandleFunc("PUT /sessions/{id}/answers/{questionId}", h.withSession(h.answer))
	mux.HandleFunc("GET /sessions/{id}/result", h.withSession(h.result))
	mux.HandleFunc("GET /{$}", serveDocs)
	mux.HandleFunc("GET /openapi.yaml", serveSpec)
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	return mux
}

// withSession rejects malformed session ids before they reach the store.
func (h *handler) withSession(next func(http.ResponseWriter, *http.Request, string)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		if !sessionIDPattern.MatchString(id) {
			if r.Method == http.MethodDelete {
				w.WriteHeader(http.StatusNoContent) // nothing to delete
				return
			}
			h.fail(w, &quiz.Error{Code: quiz.ErrSessionNotFound, Message: "Seja ne obstaja ali je potekla."})
			return
		}
		next(w, r, id)
	}
}

func (h *handler) create(w http.ResponseWriter, r *http.Request) {
	st, err := h.svc.Create(r.Context())
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, st)
}

func (h *handler) get(w http.ResponseWriter, r *http.Request, id string) {
	st, err := h.svc.Get(r.Context(), id)
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, st)
}

func (h *handler) answer(w http.ResponseWriter, r *http.Request, id string) {
	qid := r.PathValue("questionId")
	var body struct {
		OptionID string `json:"optionId"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBody))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&body); err != nil || !idPattern.MatchString(body.OptionID) {
		h.fail(w, &quiz.Error{Code: quiz.ErrInvalidOption, Message: `Pričakujem {"optionId": "..."}.`})
		return
	}
	if !idPattern.MatchString(qid) {
		h.fail(w, &quiz.Error{Code: quiz.ErrInvalidQuestion, Message: "Neznano vprašanje."})
		return
	}
	st, err := h.svc.Answer(r.Context(), id, qid, body.OptionID)
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, st)
}

func (h *handler) result(w http.ResponseWriter, r *http.Request, id string) {
	res, err := h.svc.Result(r.Context(), id)
	if err != nil {
		h.fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *handler) delete(w http.ResponseWriter, r *http.Request, id string) {
	if err := h.svc.Delete(r.Context(), id); err != nil {
		h.fail(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

var statusOf = map[quiz.ErrorCode]int{
	quiz.ErrSessionNotFound: http.StatusNotFound,
	quiz.ErrInvalidQuestion: http.StatusBadRequest,
	quiz.ErrInvalidOption:   http.StatusBadRequest,
	quiz.ErrStaleRevision:   http.StatusConflict,
	quiz.ErrNotFinished:     http.StatusConflict,
}

func (h *handler) fail(w http.ResponseWriter, err error) {
	var qe *quiz.Error
	if errors.As(err, &qe) {
		writeJSON(w, statusOf[qe.Code], map[string]string{"code": string(qe.Code), "message": qe.Message})
		return
	}
	h.log.Error("request failed", "err", err)
	writeJSON(w, http.StatusInternalServerError, map[string]string{"code": "INTERNAL", "message": "Napaka na strežniku. Poskusi znova."})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
