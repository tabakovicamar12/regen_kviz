package api

import (
	"encoding/json"
	"io"
	"net/http"
	"os"
	"reflect"
	"strings"
	"testing"
)

// TestE2E plays a whole quiz against a running API (sam local, a deployed stack or cmd/server):
//
//	API_URL=http://127.0.0.1:3000 go test ./internal/api -run E2E -v
func TestE2E(t *testing.T) {
	api := strings.TrimRight(os.Getenv("API_URL"), "/")
	if api == "" {
		t.Skip("API_URL is not set")
	}
	call := func(method, path, body string, want int) map[string]any {
		t.Helper()
		req, err := http.NewRequest(method, api+path, strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Content-Type", "application/json")
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		raw, _ := io.ReadAll(res.Body)
		if res.StatusCode != want {
			t.Fatalf("%s %s: got %d, want %d: %s", method, path, res.StatusCode, want, raw)
		}
		var out map[string]any
		_ = json.Unmarshal(raw, &out)
		return out
	}

	st := call("POST", "/sessions", "", http.StatusCreated)
	base := "/sessions/" + st["sessionId"].(string)
	call("GET", base+"/result", "", http.StatusConflict)

	answered := 0
	for st["current"] != nil {
		q := st["current"].(map[string]any)
		path := base + "/answers/" + q["id"].(string)
		body := `{"optionId":"` + q["options"].([]any)[0].(map[string]any)["id"].(string) + `"}`

		call("PUT", path, `{"optionId":"no-such-option"}`, http.StatusBadRequest)
		first := call("PUT", path, body, http.StatusOK)
		again := call("PUT", path, body, http.StatusOK)
		if !reflect.DeepEqual(first, again) {
			t.Fatalf("double submit of %s changed the state", q["id"])
		}
		if refreshed := call("GET", base, "", http.StatusOK); !reflect.DeepEqual(first, refreshed) {
			t.Fatalf("refresh after %s returned another state", q["id"])
		}
		st = first
		if answered++; answered > 12 {
			t.Fatal("quiz is longer than 12 questions")
		}
	}
	if answered < 8 {
		t.Fatalf("quiz has only %d questions", answered)
	}

	res := call("GET", base+"/result", "", http.StatusOK)
	if !reflect.DeepEqual(res, call("GET", base+"/result", "", http.StatusOK)) {
		t.Fatal("result is not reproducible")
	}
	t.Logf("%d questions, score %v", answered, res["score"])

	call("DELETE", base, "", http.StatusNoContent)
	call("GET", base, "", http.StatusNotFound)
}
