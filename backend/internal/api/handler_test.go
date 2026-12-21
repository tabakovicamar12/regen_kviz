package api

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/aws/aws-lambda-go/events"

	"github.com/tabakovicamar12/regen-kviz/backend/internal/quiz"
	"github.com/tabakovicamar12/regen-kviz/backend/internal/service"
	"github.com/tabakovicamar12/regen-kviz/backend/internal/store"
)

func newHandler() http.Handler {
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	svc := &service.Service{Store: store.NewMemory(), FollowUps: quiz.RulesSelector{}, TTL: time.Hour, Log: log}
	return New(svc, log)
}

func do(t *testing.T, h http.Handler, method, path, body string) (int, map[string]any) {
	t.Helper()
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(method, path, strings.NewReader(body)))
	var out map[string]any
	_ = json.Unmarshal(rec.Body.Bytes(), &out)
	return rec.Code, out
}

func TestHTTPFlow(t *testing.T) {
	h := newHandler()
	code, st := do(t, h, "POST", "/sessions", "")
	if code != http.StatusCreated {
		t.Fatalf("create: %d", code)
	}
	id := st["sessionId"].(string)
	base := "/sessions/" + id

	if code, _ := do(t, h, "GET", base+"/result", ""); code != http.StatusConflict {
		t.Fatalf("early result: %d", code)
	}
	for st["current"] != nil {
		q := st["current"].(map[string]any)
		opt := q["options"].([]any)[0].(map[string]any)["id"].(string)
		code, st = do(t, h, "PUT", base+"/answers/"+q["id"].(string), `{"optionId":"`+opt+`"}`)
		if code != http.StatusOK {
			t.Fatalf("answer %s: %d %v", q["id"], code, st)
		}
	}
	code, res := do(t, h, "GET", base+"/result", "")
	if code != http.StatusOK || res["score"] == nil {
		t.Fatalf("result: %d %v", code, res)
	}
	if code, _ := do(t, h, "DELETE", base, ""); code != http.StatusNoContent {
		t.Fatalf("delete: %d", code)
	}
	if code, _ := do(t, h, "GET", base, ""); code != http.StatusNotFound {
		t.Fatalf("after delete: %d", code)
	}
}

func TestHTTPRejectsBadInput(t *testing.T) {
	h := newHandler()
	_, st := do(t, h, "POST", "/sessions", "")
	base := "/sessions/" + st["sessionId"].(string)

	cases := []struct {
		name, method, path, body string
		status                   int
		code                     string
	}{
		{"unknown session", "GET", "/sessions/0123456789abcdef0123456789abcdef", "", 404, "SESSION_NOT_FOUND"},
		{"malformed session id", "GET", "/sessions/DROP%20TABLE", "", 404, ""},
		{"not json", "PUT", base + "/answers/sleep_quality", "tired", 400, "INVALID_OPTION"},
		{"extra field", "PUT", base + "/answers/sleep_quality", `{"optionId":"tired","points":100}`, 400, "INVALID_OPTION"},
		{"unknown option", "PUT", base + "/answers/sleep_quality", `{"optionId":"great"}`, 400, "INVALID_OPTION"},
		{"unknown question", "PUT", base + "/answers/bmi", `{"optionId":"x"}`, 400, "INVALID_QUESTION"},
		{"skipped ahead", "PUT", base + "/answers/relax", `{"optionId":"daily"}`, 400, "INVALID_QUESTION"},
		{"huge body", "PUT", base + "/answers/sleep_quality", `{"optionId":"` + strings.Repeat("a", 5000) + `"}`, 400, "INVALID_OPTION"},
	}
	for _, c := range cases {
		status, body := do(t, h, c.method, c.path, c.body)
		if status != c.status || (c.code != "" && body["code"] != c.code) {
			t.Errorf("%s: %d %v, want %d %s", c.name, status, body, c.status, c.code)
		}
	}
}

func TestLambdaAdapter(t *testing.T) {
	fn := LambdaAdapter(newHandler())
	ev := events.APIGatewayV2HTTPRequest{RawPath: "/sessions"}
	ev.RequestContext.HTTP.Method = "POST"
	res, err := fn(context.Background(), ev)
	if err != nil || res.StatusCode != http.StatusCreated || !strings.Contains(res.Body, `"sessionId"`) {
		t.Fatalf("%d %s %v", res.StatusCode, res.Body, err)
	}
	if !strings.HasPrefix(res.Headers["Content-Type"], "application/json") {
		t.Fatalf("headers: %v", res.Headers)
	}
}

// The spec must describe every route the handler serves.
func TestDocs(t *testing.T) {
	h := newHandler()
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("GET", "/", nil))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "swagger-ui") {
		t.Fatalf("docs page: %d", rec.Code)
	}
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("GET", "/openapi.yaml", nil))
	for _, path := range []string{"/sessions:", "/sessions/{id}:", "/sessions/{id}/answers/{questionId}:", "/sessions/{id}/result:", "/health:"} {
		if !strings.Contains(rec.Body.String(), "\n  "+path+"\n") {
			t.Errorf("spec is missing %s", path)
		}
	}
	if code, _ := do(t, h, "GET", "/unknown", ""); code != http.StatusNotFound {
		t.Fatalf("unknown path: %d", code)
	}
}
