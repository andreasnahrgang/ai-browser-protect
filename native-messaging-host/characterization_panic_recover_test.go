package main

import (
	"bytes"
	"encoding/base64"
	"log/slog"
	"strings"
	"testing"
)

type panickingKeyWrapper struct{}

func (panickingKeyWrapper) Provider() string { return "panicking-fake" }
func (panickingKeyWrapper) Available() bool  { return true }
func (panickingKeyWrapper) Wrap(keyID string, dataKey []byte) ([]byte, error) {
	panic("boom: keystore exploded")
}
func (panickingKeyWrapper) Unwrap(keyID string, wrapped []byte) ([]byte, error) {
	panic("boom: keystore exploded")
}
func (panickingKeyWrapper) Delete(keyID string) error {
	panic("boom: keystore exploded")
}

// TestPanicRecoveryKeepsServing pins the request_panic contract: a panic
// inside a handler arm becomes the generic failure response, is logged with
// the panic value and stack, and handleRequest returns normally — the native
// messaging channel keeps serving instead of crashing the host.
// INTENT (accepted 2026-12-19): handleRequest does not nil-guard its logger;
// production always passes the non-nil logger built in main, so a nil logger
// is a host wiring error rather than a recoverable request failure.
func TestPanicRecoveryKeepsServing(t *testing.T) {
	logs := &bytes.Buffer{}
	logger := slog.New(slog.NewTextHandler(logs, nil))

	previous := activeKeyWrapper
	t.Cleanup(func() { activeKeyWrapper = previous })
	activeKeyWrapper = panickingKeyWrapper{}

	dataKey := base64.StdEncoding.EncodeToString(make([]byte, vaultKeyBytes))

	response := handleRequest(Request{
		ProtocolVersion: protocolVersion,
		Type:            "WRAP_VAULT_KEY",
		KeyID:           testKeyID,
		DataKey:         dataKey,
	}, logger)

	if response.Success {
		t.Fatalf("expected the panic to fail the request, got %#v", response)
	}
	if response.Error != "internal error" {
		t.Fatalf("expected generic internal error, got %q", response.Error)
	}
	if !strings.Contains(logs.String(), "request_panic") {
		t.Fatalf("expected request_panic in logs, got:\n%s", logs.String())
	}
	if !strings.Contains(logs.String(), "boom: keystore exploded") {
		t.Fatalf("expected the panic value in logs, got:\n%s", logs.String())
	}
}
