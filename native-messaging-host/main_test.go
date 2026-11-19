package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"strings"
	"testing"
)

func rulesJSON(t *testing.T, rules []CompanySecretRule) string {
	t.Helper()
	data, err := json.Marshal(struct {
		Rules []CompanySecretRule `json:"rules"`
	}{Rules: rules})
	if err != nil {
		t.Fatalf("marshal rules: %v", err)
	}
	return string(data)
}

func writeRulesFile(t *testing.T, content string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "company-secrets.json")
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatalf("write rules file: %v", err)
	}
	return path
}

func TestLoadRulesFromMissingFile(t *testing.T) {
	_, err := loadRulesFrom(filepath.Join(t.TempDir(), "does-not-exist.json"))
	if err == nil {
		t.Fatal("expected an error for a missing rules file")
	}
	if !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("expected a not-exist error, got %v", err)
	}
}

func TestLoadRulesFromRejectsOversizeFile(t *testing.T) {
	path := writeRulesFile(t, strings.Repeat("a", maxRulesFileBytes+1))

	_, err := loadRulesFrom(path)
	if err == nil || !strings.Contains(err.Error(), "exceeds the size limit") {
		t.Fatalf("expected the size-limit error, got %v", err)
	}
}

func TestLoadRulesFromRejectsMalformedJSON(t *testing.T) {
	path := writeRulesFile(t, `{"rules": [`)

	if _, err := loadRulesFrom(path); err == nil {
		t.Fatal("expected an error for malformed JSON")
	}
}

func TestLoadRulesFromRejectsTooManyRules(t *testing.T) {
	rules := make([]CompanySecretRule, maxRules+1)
	for i := range rules {
		rules[i] = CompanySecretRule{ID: "rule", Pattern: "^x$", EntityType: "TICKET_ID", Enabled: true}
	}
	path := writeRulesFile(t, rulesJSON(t, rules))

	_, err := loadRulesFrom(path)
	if err == nil || !strings.Contains(err.Error(), "too many rules") {
		t.Fatalf("expected the too-many-rules error, got %v", err)
	}
}

func TestLoadRulesFromAcceptsExactlyMaxRules(t *testing.T) {
	rules := make([]CompanySecretRule, maxRules)
	for i := range rules {
		rules[i] = CompanySecretRule{ID: "rule", Pattern: "^x$", EntityType: "TICKET_ID", Enabled: true}
	}
	path := writeRulesFile(t, rulesJSON(t, rules))

	got, err := loadRulesFrom(path)
	if err != nil {
		t.Fatalf("loadRulesFrom: %v", err)
	}
	if len(got) != maxRules {
		t.Fatalf("expected %d rules at the cap, got %d", maxRules, len(got))
	}
}

func TestLoadRulesFromFiltersDisabledAndPreservesOrder(t *testing.T) {
	rules := []CompanySecretRule{
		{ID: "first", Pattern: "^first$", EntityType: "TICKET_ID", Enabled: true},
		{ID: "disabled", Pattern: "^disabled$", EntityType: "TICKET_ID", Enabled: false},
		{ID: "last", Pattern: "^last$", EntityType: "PROJECT_CODE", Enabled: true},
	}
	path := writeRulesFile(t, rulesJSON(t, rules))

	got, err := loadRulesFrom(path)
	if err != nil {
		t.Fatalf("loadRulesFrom: %v", err)
	}
	if len(got) != 2 || got[0].ID != "first" || got[1].ID != "last" {
		t.Fatalf("expected the two enabled rules in file order, got %+v", got)
	}
}

// The host must not act as a third regex authority. Patterns the Go RE2 engine
// rejects are not necessarily invalid for the pipeline: RE2 has no lookarounds
// or backreferences, and dialect support moves between releases. The host
// forwards every enabled rule and the pipeline's report is what prunes it.
func TestLoadRulesFromForwardsPatternsGoCannotCompile(t *testing.T) {
	patterns := []string{
		`^(?!public)$`, // lookahead: no RE2 support
		`^(\w+)-\1$`,   // backreference: no RE2 support
	}
	for _, pattern := range patterns {
		if _, err := regexp.Compile(pattern); err == nil {
			t.Fatalf("test fixture %q unexpectedly compiles under Go RE2", pattern)
		}
	}

	rules := make([]CompanySecretRule, 0, len(patterns))
	for i, pattern := range patterns {
		rules = append(rules, CompanySecretRule{
			ID:         string(rune('a' + i)),
			Pattern:    pattern,
			EntityType: "CUSTOM_SECRET",
			Enabled:    true,
		})
	}
	path := writeRulesFile(t, rulesJSON(t, rules))

	got, err := loadRulesFrom(path)
	if err != nil {
		t.Fatalf("loadRulesFrom: %v", err)
	}
	if len(got) != len(patterns) {
		t.Fatalf("expected %d forwarded rules, got %d: %+v", len(patterns), len(got), got)
	}
	for i, rule := range got {
		if rule.Pattern != patterns[i] {
			t.Fatalf("rule %d pattern = %q, want %q", i, rule.Pattern, patterns[i])
		}
	}
}

func TestLoadPackFromLegacyFileReportsLegacyMeta(t *testing.T) {
	rules := []CompanySecretRule{
		{ID: "ticket", Pattern: "^TICKET-[0-9]+$", EntityType: "TICKET_ID", Enabled: true},
	}
	path := writeRulesFile(t, rulesJSON(t, rules))

	gotRules, pack, err := loadPackFrom(path)
	if err != nil {
		t.Fatalf("loadPackFrom: %v", err)
	}
	if len(gotRules) != 1 {
		t.Fatalf("expected one enabled rule, got %+v", gotRules)
	}
	if pack == nil {
		t.Fatal("a legacy file still reports pack identity")
	}
	if pack.SchemaVersion != 1 || pack.PackID != "legacy" || pack.SignatureState != "unsigned-legacy" {
		t.Fatalf("unexpected legacy pack metadata: %+v", pack)
	}
}

func TestLoadPackFromV2PreservesMetadataAndRuleFields(t *testing.T) {
	content := `{
		"schemaVersion": 2,
		"packId": "tenant-pack",
		"packVersion": "1.2.3",
		"publisher": "Example Corp",
		"tenantId": "tenant-1",
		"createdAt": "2026-11-19T00:00:00Z",
		"minExtensionVersion": "0.6.0",
		"keyId": "key-1",
		"signatureState": "verified",
		"rules": [
			{
				"id": "project",
				"name": "Project code",
				"pattern": "PRJ-[A-Z]+",
				"entityType": "PROJECT_CODE",
				"displayLabel": "Project",
				"replacementTemplate": "PROJECT",
				"priority": 150,
				"enabled": true,
				"severity": "high",
				"context": { "keywords": ["project"], "window": 40 },
				"allowlist": ["PRJ-TEST"],
				"examples": { "positive": ["PRJ-ABC"], "negative": ["PRJ-"] }
			}
		]
	}`
	path := writeRulesFile(t, content)

	rules, pack, err := loadPackFrom(path)
	if err != nil {
		t.Fatalf("loadPackFrom: %v", err)
	}
	if pack == nil || pack.SchemaVersion != 2 || pack.PackID != "tenant-pack" ||
		pack.SignatureState != "verified" || pack.TenantID != "tenant-1" {
		t.Fatalf("unexpected v2 pack metadata: %+v", pack)
	}
	if len(rules) != 1 {
		t.Fatalf("expected one rule, got %+v", rules)
	}
	rule := rules[0]
	if rule.DisplayLabel != "Project" || rule.Severity != "high" ||
		rule.Context == nil || rule.Context.Window != 40 || len(rule.Allowlist) != 1 ||
		rule.Examples == nil || len(rule.Examples.Positive) != 1 {
		t.Fatalf("v2 rule metadata was not forwarded: %+v", rule)
	}
}

func TestLoadPackFromRejectsInvalidV2Metadata(t *testing.T) {
	base := `"packId":"p","packVersion":"1.0.0","publisher":"Pub","createdAt":"2026-11-19T00:00:00Z","minExtensionVersion":"0.6.0","keyId":"k","rules":[]`
	cases := map[string]string{
		"unsupported schema": `{"schemaVersion":3,` + base + `}`,
		"missing metadata":   `{"schemaVersion":2,"rules":[]}`,
		"unknown signature":  `{"schemaVersion":2,"signatureState":"trusted",` + base + `}`,
	}
	for name, content := range cases {
		t.Run(name, func(t *testing.T) {
			path := writeRulesFile(t, content)
			if _, _, err := loadPackFrom(path); err == nil {
				t.Fatalf("expected an error for %s", name)
			}
		})
	}
}

func TestRulesFilePathUsesProgramData(t *testing.T) {
	programData := t.TempDir()
	t.Setenv("ProgramData", programData)

	want := filepath.Join(programData, "PrivacyGuardrail", "company-secrets.json")
	if got := rulesFilePath(); got != want {
		t.Fatalf("rulesFilePath() = %q, want %q", got, want)
	}
}

func TestHandleRequest(t *testing.T) {
	programData := t.TempDir()
	t.Setenv("ProgramData", programData)
	rulesDir := filepath.Join(programData, "PrivacyGuardrail")
	if err := os.MkdirAll(rulesDir, 0o700); err != nil {
		t.Fatalf("mkdir rules dir: %v", err)
	}
	rulesPath := filepath.Join(rulesDir, "company-secrets.json")
	content := rulesJSON(t, []CompanySecretRule{
		{ID: "ticket", Pattern: "^TICKET-[0-9]+$", EntityType: "TICKET_ID", Enabled: true},
	})
	if err := os.WriteFile(rulesPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write rules file: %v", err)
	}

	cases := []struct {
		name        string
		request     Request
		wantSuccess bool
		wantError   string
		wantRules   int
	}{
		{name: "ping", request: Request{Type: "PING"}, wantSuccess: true},
		{
			name:        "unknown type",
			request:     Request{Type: "DELETE_EVERYTHING"},
			wantSuccess: false,
			wantError:   "Unknown type",
		},
		{name: "get rules", request: Request{Type: "GET_RULES"}, wantSuccess: true, wantRules: 1},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := handleRequest(tc.request)
			if got.Success != tc.wantSuccess {
				t.Fatalf("Success = %v, want %v (response %+v)", got.Success, tc.wantSuccess, got)
			}
			if got.Error != tc.wantError {
				t.Fatalf("Error = %q, want %q", got.Error, tc.wantError)
			}
			if len(got.Rules) != tc.wantRules {
				t.Fatalf("len(Rules) = %d, want %d", len(got.Rules), tc.wantRules)
			}
		})
	}
}

func TestHandleRequestReportsMissingRulesFile(t *testing.T) {
	t.Setenv("ProgramData", t.TempDir())

	got := handleRequest(Request{Type: "GET_RULES"})
	if got.Success {
		t.Fatalf("expected failure for a missing rules file, got %+v", got)
	}
	if got.Error == "" {
		t.Fatal("expected the load error to be reported to the extension")
	}
}

func TestWriteResponseFraming(t *testing.T) {
	resp := Response{
		Success: true,
		Rules: []CompanySecretRule{
			{ID: "ticket", Pattern: "^TICKET-[0-9]+$", EntityType: "TICKET_ID", Enabled: true},
		},
	}

	var buf bytes.Buffer
	if err := writeResponse(&buf, resp); err != nil {
		t.Fatalf("writeResponse: %v", err)
	}

	raw := buf.Bytes()
	if len(raw) < 4 {
		t.Fatalf("response shorter than its length prefix: %d bytes", len(raw))
	}
	prefix := binary.LittleEndian.Uint32(raw[:4])
	body := raw[4:]
	if int(prefix) != len(body) {
		t.Fatalf("length prefix = %d, body = %d bytes", prefix, len(body))
	}

	var got Response
	if err := json.Unmarshal(body, &got); err != nil {
		t.Fatalf("decode framed body: %v", err)
	}
	if !reflect.DeepEqual(got, resp) {
		t.Fatalf("decoded response = %+v, want %+v", got, resp)
	}
}

type failingWriter struct {
	err        error
	failWrites int // number of successful writes before failing; 0 fails immediately
	writes     int
}

func (w *failingWriter) Write(p []byte) (int, error) {
	w.writes++
	if w.writes > w.failWrites {
		return 0, w.err
	}
	return len(p), nil
}

func TestWriteResponsePropagatesWriteErrors(t *testing.T) {
	writeErr := errors.New("stdout closed")

	for _, tc := range []struct {
		name       string
		failWrites int
	}{
		{name: "length prefix", failWrites: 0},
		{name: "json body", failWrites: 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			w := &failingWriter{err: writeErr, failWrites: tc.failWrites}
			err := writeResponse(w, Response{Success: true})
			if !errors.Is(err, writeErr) {
				t.Fatalf("writeResponse error = %v, want %v", err, writeErr)
			}
		})
	}
}
