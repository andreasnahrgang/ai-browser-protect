package main

import (
	"context"
	"errors"
	"log/slog"
	"os"
	"path/filepath"
	"testing"
)

func auditTestLogger() *slog.Logger {
	return slog.New(slog.NewTextHandler(os.Stderr, nil))
}

func withSiemTestSpool(t *testing.T) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "spool.jsonl")
	old := siemSpoolPathOverride
	siemSpoolPathOverride = path
	t.Cleanup(func() { siemSpoolPathOverride = old })
	return path
}

func TestAuditBatchSpoolsForwardsAndAcks(t *testing.T) {
	path := withSiemTestSpool(t)
	oldSend := siemSend
	var batches [][][]byte
	siemSend = func(_ context.Context, _, _ string, batch [][]byte) error {
		batches = append(batches, batch)
		return nil
	}
	t.Cleanup(func() { siemSend = oldSend })

	response := handleRequest(Request{
		Type:         "AUDIT_BATCH",
		Events:       []string{`{"id":1}`, `{"id":2}`},
		LastSequence: 7,
		Siem:         []byte(`{"enabled":true,"endpoint":"https://siem.example/ingest","authToken":"t"}`),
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
	oldSend := siemSend
	siemSend = func(_ context.Context, _, _ string, _ [][]byte) error {
		return errors.New("endpoint unavailable")
	}
	t.Cleanup(func() { siemSend = oldSend })

	response := handleRequest(Request{
		Type:   "AUDIT_BATCH",
		Events: []string{`{"id":1}`},
		Siem:   []byte(`{"enabled":true,"endpoint":"https://siem.example/ingest"}`),
	}, auditTestLogger())

	if !response.Success || response.Accepted != 1 {
		t.Fatalf("response = %+v, want success: spooling is the durability guarantee", response)
	}
	data, err := os.ReadFile(path)
	if err != nil || len(data) == 0 {
		t.Fatalf("failed batch must stay spooled: %v %q", err, data)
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
