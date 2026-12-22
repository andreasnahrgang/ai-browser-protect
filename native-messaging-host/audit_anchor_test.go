package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func withAuditAnchorPath(t *testing.T) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "PrivacyGuardrail", "audit-anchor.json")
	previous := auditAnchorPathOverride
	auditAnchorPathOverride = path
	t.Cleanup(func() { auditAnchorPathOverride = previous })
	return path
}

func anchorRequest(t *testing.T, count int, headHash string) Request {
	t.Helper()
	payload, err := json.Marshal(auditAnchor{
		Version:       auditAnchorVersion,
		Count:         count,
		FirstSequence: 1,
		FirstPrevHash: "GENESIS",
		HeadHash:      headHash,
		UpdatedAt:     1_800_000_000_000,
		KeyID:         "0011223344556677",
		Hmac:          strings.Repeat("a", 64),
	})
	if err != nil {
		t.Fatalf("marshal anchor request: %v", err)
	}
	return Request{Type: "ANCHOR_AUDIT_CHECKPOINT", AuditAnchor: payload}
}

func readAnchorResponse(t *testing.T, response Response) auditAnchor {
	t.Helper()
	var anchor auditAnchor
	if err := json.Unmarshal(response.AuditAnchor, &anchor); err != nil {
		t.Fatalf("decode response anchor: %v", err)
	}
	return anchor
}

func TestAuditAnchorWritesReadsAndOverwrites(t *testing.T) {
	// windows: POSIX permission bits (0600) are not enforced by os.Chmod — see W1.5
	if runtime.GOOS == "windows" {
		t.Skip("windows: POSIX permission bits are not enforced — see W1.5")
	}
	path := withAuditAnchorPath(t)

	empty := handleRequest(Request{Type: "GET_AUDIT_ANCHOR"}, testLogger())
	if !empty.Success || len(empty.AuditAnchor) != 0 {
		t.Fatalf("empty get = %+v, want success without an anchor", empty)
	}

	first := handleRequest(anchorRequest(t, 1, strings.Repeat("1", 64)), testLogger())
	if !first.Success {
		t.Fatalf("anchor failed: %+v", first)
	}
	if got := readAnchorResponse(t, first); got.Count != 1 || got.HeadHash != strings.Repeat("1", 64) {
		t.Fatalf("stored anchor = %+v, want count=1", got)
	}

	info, err := os.Stat(path)
	if err != nil {
		t.Fatalf("stat anchor: %v", err)
	}
	if perm := info.Mode().Perm(); perm != 0o600 {
		t.Fatalf("anchor permissions = %o, want 600", perm)
	}

	read := handleRequest(Request{Type: "GET_AUDIT_ANCHOR"}, testLogger())
	if !read.Success {
		t.Fatalf("get failed: %+v", read)
	}
	if got := readAnchorResponse(t, read); got.Count != 1 || got.KeyID != "0011223344556677" {
		t.Fatalf("read anchor = %+v, want count=1", got)
	}

	overwrite := handleRequest(anchorRequest(t, 2, strings.Repeat("2", 64)), testLogger())
	if !overwrite.Success {
		t.Fatalf("overwrite failed: %+v", overwrite)
	}
	read = handleRequest(Request{Type: "GET_AUDIT_ANCHOR"}, testLogger())
	if got := readAnchorResponse(t, read); got.Count != 2 || got.HeadHash != strings.Repeat("2", 64) {
		t.Fatalf("anchor after overwrite = %+v, want count=2", got)
	}

	entries, err := os.ReadDir(filepath.Dir(path))
	if err != nil {
		t.Fatalf("read anchor dir: %v", err)
	}
	if len(entries) != 1 || entries[0].Name() != "audit-anchor.json" {
		t.Fatalf("anchor dir entries = %v, want only audit-anchor.json", entries)
	}
}

func TestAuditAnchorRejectsMalformedInput(t *testing.T) {
	path := withAuditAnchorPath(t)

	cases := map[string]Request{
		"missing":  {Type: "ANCHOR_AUDIT_CHECKPOINT"},
		"not json": {Type: "ANCHOR_AUDIT_CHECKPOINT", AuditAnchor: json.RawMessage(`{`)},
		"shape":    {Type: "ANCHOR_AUDIT_CHECKPOINT", AuditAnchor: json.RawMessage(`{"count":1}`)},
		"version": {Type: "ANCHOR_AUDIT_CHECKPOINT", AuditAnchor: json.RawMessage(
			`{"version":9,"count":1,"headHash":"` + strings.Repeat("1", 64) + `","keyId":"0011223344556677","updatedAt":1,"hmac":"` + strings.Repeat("a", 64) + `"}`,
		)},
		"oversized": {Type: "ANCHOR_AUDIT_CHECKPOINT", AuditAnchor: json.RawMessage(
			`{"padding":"` + strings.Repeat("x", maxAuditAnchorBytes) + `"}`,
		)},
	}
	for name, request := range cases {
		if response := handleRequest(request, testLogger()); response.Success {
			t.Fatalf("%s: expected rejection, got %+v", name, response)
		}
	}

	if _, err := os.Stat(path); !os.IsNotExist(err) {
		t.Fatalf("rejected anchors must not be written, stat err=%v", err)
	}
}

func TestAuditAnchorStoresNoExtraFields(t *testing.T) {
	path := withAuditAnchorPath(t)

	payload := json.RawMessage(`{"version":1,"count":1,"firstSequence":1,"firstPrevHash":"GENESIS","headHash":"` + strings.Repeat("1", 64) + `","updatedAt":1800000000000,"keyId":"0011223344556677","hmac":"` + strings.Repeat("a", 64) + `","prompt":"SECRET-PROMPT"}`)
	response := handleRequest(Request{Type: "ANCHOR_AUDIT_CHECKPOINT", AuditAnchor: payload}, testLogger())
	if !response.Success {
		t.Fatalf("anchor failed: %+v", response)
	}

	written, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read anchor: %v", err)
	}
	if strings.Contains(string(written), "SECRET-PROMPT") {
		t.Fatalf("anchor file contains caller content: %s", written)
	}
}
