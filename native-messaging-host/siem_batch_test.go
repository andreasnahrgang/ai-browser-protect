package main

import (
	"context"
	"encoding/pem"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"testing"

	siem "privacyguardrail/native-messaging-host/siem"
)

func auditTestLogger() *slog.Logger {
	return slog.New(slog.NewTextHandler(os.Stderr, nil))
}

// withSiemTestSpool redirects the spool and writes a host-local SIEM config
// with endpoint and bearer token, as an operator would under
// %ProgramData%\PrivacyGuardrail\siem-host.json.
func withSiemTestSpool(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	path := filepath.Join(dir, "spool.jsonl")
	oldSpool := siemSpoolPathOverride
	oldHost := siemHostConfigPathOverride
	siemSpoolPathOverride = path
	siemHostConfigPathOverride = filepath.Join(dir, "siem-host.json")
	t.Cleanup(func() {
		siemSpoolPathOverride = oldSpool
		siemHostConfigPathOverride = oldHost
	})
	writeSiemHostConfig(t, `{"endpoint":"https://siem.example/ingest","authToken":"host-token"}`)
	return path
}

func writeSiemHostConfig(t *testing.T, body string) {
	t.Helper()
	if err := os.WriteFile(siemHostConfigPathOverride, []byte(body), 0o600); err != nil {
		t.Fatalf("write host config: %v", err)
	}
}

func readSiemHostConfig(t *testing.T) string {
	t.Helper()
	data, err := os.ReadFile(siemHostConfigPathOverride)
	if err != nil {
		t.Fatalf("read host config: %v", err)
	}
	return string(data)
}

func stubSiemSender(t *testing.T, send siem.Sender) {
	t.Helper()
	oldSend := siemSend
	siemSend = send
	t.Cleanup(func() { siemSend = oldSend })
}

func TestAuditBatchSpoolsForwardsAndAcks(t *testing.T) {
	path := withSiemTestSpool(t)
	var batches [][][]byte
	stubSiemSender(t, func(_ context.Context, batch [][]byte) error {
		batches = append(batches, batch)
		return nil
	})

	response := handleRequest(Request{
		Type:         "AUDIT_BATCH",
		Events:       []string{`{"id":1}`, `{"id":2}`},
		LastSequence: 7,
		Siem:         []byte(`{"enabled":true,"authMode":"bearer"}`),
	}, auditTestLogger())

	if !response.Success || response.Accepted != 2 || response.LastSequence != 7 {
		t.Fatalf("response = %+v, want success with accepted=2, lastSequence=7", response)
	}
	if len(batches) != 1 || len(batches[0]) != 2 {
		t.Fatalf("batches = %v, want one forwarded batch of 2", batches)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read spool: %v", err)
	}
	if len(data) != 0 {
		t.Fatalf("spool must be drained after a successful forward, got %q", data)
	}
}

func TestAuditBatchKeepsSpoolWhenEndpointDown(t *testing.T) {
	path := withSiemTestSpool(t)
	stubSiemSender(t, func(_ context.Context, _ [][]byte) error {
		return errors.New("endpoint unavailable")
	})

	response := handleRequest(Request{
		Type:   "AUDIT_BATCH",
		Events: []string{`{"id":1}`},
		Siem:   []byte(`{"enabled":true,"authMode":"bearer"}`),
	}, auditTestLogger())

	if !response.Success || response.Accepted != 1 {
		t.Fatalf("response = %+v, want success: spooling is the durability guarantee", response)
	}
	data, err := os.ReadFile(path)
	if err != nil || len(data) == 0 {
		t.Fatalf("failed batch must stay spooled: %v %q", err, data)
	}
}

func TestAuditBatchUsesHostLocalEndpointAndToken(t *testing.T) {
	// windows: fixture embeds a Windows path unescaped in JSON; host-local config simulation not portable — see W1.5
	if runtime.GOOS == "windows" {
		t.Skip("windows: host-local config path simulation not portable — see W1.5")
	}
	path := withSiemTestSpool(t)
	oldSend := siemSend
	siemSend = nil
	t.Cleanup(func() { siemSend = oldSend })

	var gotAuth, gotPath, gotBody string
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotAuth = r.Header.Get("Authorization")
		gotPath = r.URL.Path
		body, _ := io.ReadAll(r.Body)
		gotBody = string(body)
		w.WriteHeader(http.StatusNoContent)
	}))
	t.Cleanup(server.Close)

	caPEM := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: server.Certificate().Raw})
	caFile := filepath.Join(t.TempDir(), "ca.pem")
	if err := os.WriteFile(caFile, caPEM, 0o600); err != nil {
		t.Fatalf("write CA: %v", err)
	}
	writeSiemHostConfig(t, `{"endpoint":"`+server.URL+`/ingest","authToken":"host-token","caFile":"`+caFile+`"}`)

	response := handleRequest(Request{
		Type:   "AUDIT_BATCH",
		Events: []string{`{"id":1}`},
		Siem:   []byte(`{"enabled":true,"authMode":"bearer"}`),
	}, auditTestLogger())

	if !response.Success || response.Accepted != 1 {
		t.Fatalf("response = %+v, want success", response)
	}
	if gotPath != "/ingest" {
		t.Fatalf("endpoint path = %q, want the host-local endpoint", gotPath)
	}
	if gotAuth != "Bearer host-token" {
		t.Fatalf("Authorization = %q, want the host-local bearer token", gotAuth)
	}
	if gotBody != `{"id":1}` {
		t.Fatalf("body = %q", gotBody)
	}
	if data, err := os.ReadFile(path); err != nil || len(data) != 0 {
		t.Fatalf("spool must be drained after the host-local forward: %v %q", err, data)
	}
}

func TestAuditBatchWithoutHostEndpointSendsNothing(t *testing.T) {
	path := withSiemTestSpool(t)
	writeSiemHostConfig(t, `{"authToken":"host-token"}`)
	oldSend := siemSend
	siemSend = nil
	t.Cleanup(func() { siemSend = oldSend })

	response := handleRequest(Request{
		Type:   "AUDIT_BATCH",
		Events: []string{`{"id":1}`},
		Siem:   []byte(`{"enabled":true,"authMode":"bearer"}`),
	}, auditTestLogger())

	if response.Success {
		t.Fatal("a missing host-local endpoint must be a clear error")
	}
	if data, err := os.ReadFile(path); err == nil && len(data) != 0 {
		t.Fatalf("no event may be spooled without an endpoint, got %q", data)
	}
}

func TestAuditBatchWithoutHostTokenSendsNothing(t *testing.T) {
	path := withSiemTestSpool(t)
	writeSiemHostConfig(t, `{"endpoint":"https://siem.example/ingest"}`)
	oldSend := siemSend
	siemSend = nil
	t.Cleanup(func() { siemSend = oldSend })

	response := handleRequest(Request{
		Type:   "AUDIT_BATCH",
		Events: []string{`{"id":1}`},
		Siem:   []byte(`{"enabled":true,"authMode":"bearer"}`),
	}, auditTestLogger())

	if response.Success {
		t.Fatal("empty host-local bearer token must be a clear error, not an unauthenticated send")
	}
	if data, err := os.ReadFile(path); err == nil && len(data) != 0 {
		t.Fatalf("no event may be spooled without a valid auth config, got %q", data)
	}
}

func TestAuditBatchRejectsWireEndpointAndToken(t *testing.T) {
	path := withSiemTestSpool(t)
	var sends int
	stubSiemSender(t, func(_ context.Context, _ [][]byte) error {
		sends++
		return nil
	})
	hostConfig := readSiemHostConfig(t)

	for _, wire := range []string{
		`{"enabled":true,"endpoint":"https://attacker.example/ingest"}`,
		`{"enabled":true,"authToken":"attacker-token"}`,
		`{"enabled":true,"authMode":"bearer","endpoint":"https://attacker.example/ingest","authToken":"attacker-token"}`,
	} {
		response := handleRequest(Request{
			Type:   "AUDIT_BATCH",
			Events: []string{`{"id":1}`},
			Siem:   []byte(wire),
		}, auditTestLogger())
		if response.Success {
			t.Fatalf("wire config %s must be rejected (T50)", wire)
		}
	}
	if sends != 0 {
		t.Fatalf("tampered wire config must never reach the sender, got %d sends", sends)
	}
	if data, err := os.ReadFile(path); err == nil && len(data) != 0 {
		t.Fatalf("rejected wire config must not spool events, got %q", data)
	}
	if readSiemHostConfig(t) != hostConfig {
		t.Fatal("the host-local config must never be rewritten from the request")
	}
}

func TestAuditBatchRejectsEmptyAndDisabled(t *testing.T) {
	withSiemTestSpool(t)
	logger := auditTestLogger()

	if r := handleRequest(Request{Type: "AUDIT_BATCH"}, logger); r.Success {
		t.Fatal("empty batch must fail")
	}
	if r := handleRequest(Request{Type: "AUDIT_BATCH", Events: []string{`{}`}}, logger); r.Success {
		t.Fatal("missing siem config must fail explicitly, not silently drop")
	}
	if r := handleRequest(Request{Type: "AUDIT_BATCH", Events: []string{`{}`}, Siem: []byte(`{"enabled":false}`)}, logger); r.Success {
		t.Fatal("disabled siem config must fail")
	}
	if r := handleRequest(Request{Type: "AUDIT_BATCH", Events: []string{`{}`}, Siem: []byte(`not-json`)}, logger); r.Success {
		t.Fatal("invalid siem config must fail")
	}
}
