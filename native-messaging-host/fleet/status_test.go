package fleet

import (
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

func strPtr(value string) *string { return &value }
func intPtr(value int) *int       { return &value }
func int64Ptr(value int64) *int64 { return &value }
func boolPtr(value bool) *bool    { return &value }

func validSnapshot() Snapshot {
	return Snapshot{
		SchemaVersion:             SchemaVersion,
		GeneratedAt:               1_800_000_000_000,
		ExtensionVersion:          "0.5.0",
		HostVersion:               strPtr("1.2.0"),
		PolicySource:              "managed",
		PolicyHash:                "a1b2c3d4",
		PolicyLockedFields:        4,
		PolicyErrors:              0,
		CompanyRulesEnabled:       true,
		RulesSchemaVersion:        intPtr(2),
		RulesCount:                12,
		RulesSkipped:              1,
		RulesKeyID:                strPtr("00112233445566778899aabbccddeeff"),
		SignatureValid:            true,
		SignatureRequired:         true,
		LastRulesSyncAt:           int64Ptr(1_800_000_000_000),
		LastRulesSyncSuccess:      boolPtr(true),
		LastRulesSyncSource:       "intune",
		LastSuccessfulRulesSyncAt: int64Ptr(1_800_000_000_000),
		ProtectionEnabled:         true,
		FailClosed:                true,
	}
}

func statusPath(t *testing.T) string {
	t.Helper()
	return filepath.Join(t.TempDir(), "PrivacyGuardrail", "status.json")
}

func TestValidateAcceptsSnapshot(t *testing.T) {
	if err := Validate(validSnapshot()); err != nil {
		t.Fatalf("Validate: %v", err)
	}
	signed := validSnapshot()
	signed.PolicySource = "signed"
	if err := Validate(signed); err != nil {
		t.Fatalf("signed policy source: %v", err)
	}
}

func TestWriteAndReadRoundTrip(t *testing.T) {
	path := statusPath(t)
	now := time.UnixMilli(1_800_000_100_000)
	if _, err := WriteAt(validSnapshot(), path, now); err != nil {
		t.Fatalf("WriteAt: %v", err)
	}

	loaded, err := Read(path)
	if err != nil {
		t.Fatalf("Read: %v", err)
	}
	if loaded.StoredAt != now.UnixMilli() {
		t.Fatalf("storedAt=%d, want %d", loaded.StoredAt, now.UnixMilli())
	}
	if loaded.RulesKeyID == nil || *loaded.RulesKeyID != "00112233445566778899aabbccddeeff" {
		t.Fatalf("rulesKeyId=%v", loaded.RulesKeyID)
	}

	if runtime.GOOS != "windows" {
		info, err := os.Stat(path)
		if err != nil {
			t.Fatalf("stat: %v", err)
		}
		if info.Mode().Perm() != 0o600 {
			t.Fatalf("mode=%o, want 600", info.Mode().Perm())
		}
	}
}

func TestWriteDropsUnknownContent(t *testing.T) {
	path := statusPath(t)
	payload := map[string]any{
		"schemaVersion":       SchemaVersion,
		"generatedAt":         1_800_000_000_000,
		"extensionVersion":    "0.5.0",
		"policySource":        "local",
		"policyHash":          "abcdef01",
		"rulesCount":          0,
		"rulesSkipped":        0,
		"signatureValid":      false,
		"signatureRequired":   false,
		"lastRulesSyncSource": "none",
		"protectionEnabled":   true,
		"failClosed":          false,
		"companyRulesEnabled": false,
		"policyLockedFields":  0,
		"policyErrors":        0,
		"prompt":              "SECRET-PROMPT",
		"url":                 "https://internal.example/secret",
		"originalPii":         "Max Mustermann",
	}
	data, _ := json.Marshal(payload)
	snapshot, err := Parse(data)
	if err != nil {
		t.Fatalf("Parse: %v", err)
	}
	if _, err := Write(snapshot, path); err != nil {
		t.Fatalf("Write: %v", err)
	}
	written, _ := os.ReadFile(path)
	for _, forbidden := range []string{"SECRET-PROMPT", "internal.example", "Max Mustermann", "prompt", "originalPii"} {
		if strings.Contains(string(written), forbidden) {
			t.Fatalf("status file contains %q: %s", forbidden, written)
		}
	}
}

func TestParseRejectsOversizedPayload(t *testing.T) {
	data := make([]byte, MaxStatusBytes+1)
	if _, err := Parse(data); err == nil {
		t.Fatal("expected an oversized-payload error")
	}
}

func TestParseRejectsMalformedJSON(t *testing.T) {
	if _, err := Parse([]byte("{")); err == nil {
		t.Fatal("expected a parse error")
	}
}

func TestValidateRejectsInvalidValues(t *testing.T) {
	cases := map[string]func(*Snapshot){
		"schema":           func(s *Snapshot) { s.SchemaVersion = 2 },
		"generatedAt":      func(s *Snapshot) { s.GeneratedAt = 0 },
		"extensionVersion": func(s *Snapshot) { s.ExtensionVersion = "bad version!" },
		"hostVersion":      func(s *Snapshot) { s.HostVersion = strPtr("bad version!") },
		"policySource":     func(s *Snapshot) { s.PolicySource = "other" },
		"policyHash":       func(s *Snapshot) { s.PolicyHash = "NOT-HEX" },
		"lockedFields":     func(s *Snapshot) { s.PolicyLockedFields = 201 },
		"policyErrors":     func(s *Snapshot) { s.PolicyErrors = -1 },
		"rulesSchema":      func(s *Snapshot) { s.RulesSchemaVersion = intPtr(3) },
		"rulesCount":       func(s *Snapshot) { s.RulesCount = 5001 },
		"rulesSkipped":     func(s *Snapshot) { s.RulesSkipped = -1 },
		"keyID":            func(s *Snapshot) { s.RulesKeyID = strPtr("abc") },
		"lastSyncAt":       func(s *Snapshot) { s.LastRulesSyncAt = int64Ptr(0) },
		"successSyncAt":    func(s *Snapshot) { s.LastSuccessfulRulesSyncAt = int64Ptr(-1) },
		"lastSyncSource":   func(s *Snapshot) { s.LastRulesSyncSource = "other" },
	}
	for name, mutate := range cases {
		snapshot := validSnapshot()
		mutate(&snapshot)
		if err := Validate(snapshot); err == nil {
			t.Fatalf("%s: expected an error", name)
		}
	}
}

func TestReadMissingFile(t *testing.T) {
	if _, err := Read(filepath.Join(t.TempDir(), "missing.json")); err == nil {
		t.Fatal("expected a read error")
	}
}
