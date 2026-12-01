package siem

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// The integration path the forwarding actually takes: a real local HTTP
// server, the real sender, no stubs.
func TestHTTPSenderPostsNDJSONWithBearerAuth(t *testing.T) {
	var gotBody, gotAuth, gotType string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		gotBody = string(body)
		gotAuth = r.Header.Get("Authorization")
		gotType = r.Header.Get("Content-Type")
		w.WriteHeader(http.StatusNoContent)
	}))
	defer server.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	err := HTTPSender(ctx, server.URL, "token", [][]byte{[]byte(`{"id":1}`), []byte(`{"id":2}`)})
	if err != nil {
		t.Fatalf("HTTPSender: %v", err)
	}
	if gotBody != "{\"id\":1}\n{\"id\":2}" {
		t.Fatalf("body = %q", gotBody)
	}
	if gotAuth != "Bearer token" {
		t.Fatalf("Authorization = %q", gotAuth)
	}
	if gotType != "application/x-ndjson" {
		t.Fatalf("Content-Type = %q", gotType)
	}
}

func TestHTTPSenderRejectsNon2xxAndEmptyEndpoint(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusServiceUnavailable)
	}))
	defer server.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := HTTPSender(ctx, server.URL, "", [][]byte{[]byte(`{}`)}); err == nil || !strings.Contains(err.Error(), "503") {
		t.Fatalf("want a 503 error, got %v", err)
	}
	if err := HTTPSender(ctx, "", "t", [][]byte{[]byte(`{}`)}); err == nil {
		t.Fatal("empty endpoint must fail")
	}
}
