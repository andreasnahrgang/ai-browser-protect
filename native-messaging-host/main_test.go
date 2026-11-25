package main

import (
	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/x509"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"encoding/pem"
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

const testKeyID = "test-key"

// writeSignedPack writes a v2 pack and its detached Ed25519 signature under a
// temporary trust root, mirroring the installer's managed layout.
func writeSignedPack(t *testing.T, content string) string {
	t.Helper()
	dir := t.TempDir()
	t.Setenv("PRIVACY_GUARDRAIL_TRUSTED_KEYS", dir)

	publicKey, privateKey, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatalf("generate key: %v", err)
	}
	der, err := x509.MarshalPKIXPublicKey(publicKey)
	if err != nil {
		t.Fatalf("marshal public key: %v", err)
	}
	publicPEM := pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: der})
	if err := os.WriteFile(filepath.Join(dir, testKeyID+".pub"), publicPEM, 0o600); err != nil {
		t.Fatalf("write trusted key: %v", err)
	}

	path := filepath.Join(dir, "company-secrets.json")
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatalf("write pack: %v", err)
	}
	signature := base64.StdEncoding.EncodeToString(ed25519.Sign(privateKey, []byte(content))) + "\n"
	if err := os.WriteFile(strings.TrimSuffix(path, ".json")+".sig", []byte(signature), 0o600); err != nil {
		t.Fatalf("write signature: %v", err)
	}
	return path
}

func v2Pack(keyID, extra string) string {
	return `{
		"schemaVersion": 2,
		"packId": "tenant-pack",
		"packVersion": "1.2.3",
		"publisher": "Example Corp",
		"tenantId": "tenant-1",
		"createdAt": "2026-11-19T00:00:00Z",
		"minExtensionVersion": "0.6.0",
		"keyId": "` + keyID + `",
		"rules": [` + extra + `]
	}`
}

func TestLoadPackFromV2PreservesMetadataAndRuleFields(t *testing.T) {
	rule := `{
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
	}`
	path := writeSignedPack(t, v2Pack(testKeyID, rule))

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
	got := rules[0]
	if got.DisplayLabel != "Project" || got.Severity != "high" ||
		got.Context == nil || got.Context.Window != 40 || len(got.Allowlist) != 1 ||
		got.Examples == nil || len(got.Examples.Positive) != 1 {
		t.Fatalf("v2 rule metadata was not forwarded: %+v", got)
	}
}

func TestLoadPackFromRejectsInvalidV2Metadata(t *testing.T) {
	rule := `{"id":"r","pattern":"x","entityType":"TICKET_ID","priority":1,"enabled":true}`
	cases := map[string]string{
		"unsupported schema": `{"schemaVersion":3,"packId":"p","rules":[]}`,
		"missing metadata":   `{"schemaVersion":2,"rules":[]}`,
		"empty pack":         v2Pack(testKeyID, ``),
		"invalid pack id": strings.Replace(
			v2Pack(testKeyID, rule), `"packId": "tenant-pack"`, `"packId": "../../evil"`, 1,
		),
		"invalid pack version": strings.Replace(
			v2Pack(testKeyID, rule), `"packVersion": "1.2.3"`, `"packVersion": "../../evil"`, 1,
		),
		"invalid key id": v2Pack(`../../evil`, rule),
	}
	for name, content := range cases {
		t.Run(name, func(t *testing.T) {
			path := writeSignedPack(t, content)
			if _, _, err := loadPackFrom(path); err == nil {
				t.Fatalf("expected an error for %s", name)
			}
		})
	}
}

func TestLoadPackFromRejectsUnsignedV2Pack(t *testing.T) {
	path := writeRulesFile(t, v2Pack(testKeyID, `{"id":"r","pattern":"x","entityType":"TICKET_ID","priority":1,"enabled":true}`))
	_, _, err := loadPackFrom(path)
	if code := codeOf(err); code != codeSignatureMissing {
		t.Fatalf("code = %q, want %q (err %v)", code, codeSignatureMissing, err)
	}
}

func TestLoadPackFromRejectsTamperedBytes(t *testing.T) {
	path := writeSignedPack(t, v2Pack(testKeyID, `{"id":"r","pattern":"PRJ-[A-Z]+","entityType":"PROJECT_CODE","priority":1,"enabled":true}`))

	original, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read pack: %v", err)
	}
	tampered := bytes.Replace(original, []byte("PRJ-[A-Z]+"), []byte("PRJ-[A-Z]?"), 1)
	if bytes.Equal(tampered, original) {
		t.Fatal("expected a byte change")
	}
	if err := os.WriteFile(path, tampered, 0o600); err != nil {
		t.Fatalf("write tampered pack: %v", err)
	}

	_, _, err = loadPackFrom(path)
	if code := codeOf(err); code != codeSignatureInvalid {
		t.Fatalf("code = %q, want %q (err %v)", code, codeSignatureInvalid, err)
	}
}

func TestLoadPackFromRejectsUnknownOrMalformedKey(t *testing.T) {
	path := writeSignedPack(t, v2Pack("other-key", `{"id":"r","pattern":"x","entityType":"TICKET_ID","priority":1,"enabled":true}`))
	if _, _, err := loadPackFrom(path); codeOf(err) != codeKeyUnknown {
		t.Fatalf("unknown key code = %q, err %v", codeOf(err), err)
	}

	path = writeSignedPack(t, v2Pack(testKeyID, `{"id":"r","pattern":"x","entityType":"TICKET_ID","priority":1,"enabled":true}`))
	if err := os.WriteFile(filepath.Join(trustedKeysDir(), testKeyID+".pub"), []byte("not a key"), 0o600); err != nil {
		t.Fatalf("overwrite key: %v", err)
	}
	if _, _, err := loadPackFrom(path); codeOf(err) != codeKeyMalformed {
		t.Fatalf("malformed key code = %q, err %v", codeOf(err), err)
	}
}

func TestLoadPackFromRejectsRevokedPackOrKey(t *testing.T) {
	cases := map[string]string{
		"pack": `{"packIds":["tenant-pack"]}`,
		"key":  `{"keyIds":["` + testKeyID + `"]}`,
	}
	for name, list := range cases {
		t.Run(name, func(t *testing.T) {
			path := writeSignedPack(t, v2Pack(testKeyID, `{"id":"r","pattern":"x","entityType":"TICKET_ID","priority":1,"enabled":true}`))
			if err := os.WriteFile(filepath.Join(trustedKeysDir(), "revoked.json"), []byte(list), 0o600); err != nil {
				t.Fatalf("write revocation list: %v", err)
			}
			_, _, err := loadPackFrom(path)
			if code := codeOf(err); code != codePackRevoked {
				t.Fatalf("code = %q, want %q (err %v)", code, codePackRevoked, err)
			}
		})
	}
}

func TestLoadPackFromRejectsMalformedRevocationList(t *testing.T) {
	path := writeSignedPack(t, v2Pack(testKeyID, `{"id":"r","pattern":"x","entityType":"TICKET_ID","priority":1,"enabled":true}`))
	if err := os.WriteFile(filepath.Join(trustedKeysDir(), "revoked.json"), []byte("{"), 0o600); err != nil {
		t.Fatalf("write revocation list: %v", err)
	}
	if _, _, err := loadPackFrom(path); codeOf(err) != codePackMalformed {
		t.Fatalf("code = %q, err %v", codeOf(err), err)
	}
}

func TestStarterPackSignatureVerifies(t *testing.T) {
	t.Setenv("PRIVACY_GUARDRAIL_TRUSTED_KEYS", filepath.Join("..", "native-messaging-host", "trusted-keys"))
	path := filepath.Join("..", "packs", "starter", "company-secrets.json")

	rules, pack, err := loadPackFrom(path)
	if err != nil {
		t.Fatalf("starter pack must verify: %v", err)
	}
	if pack.SignatureState != "verified" {
		t.Fatalf("signature state = %q, want verified", pack.SignatureState)
	}
	if len(rules) != 10 {
		t.Fatalf("starter pack enabled %d rules, want 10", len(rules))
	}
}

func TestLegacyRulesFilePathUsesProgramData(t *testing.T) {
	programData := t.TempDir()
	t.Setenv("ProgramData", programData)

	want := filepath.Join(programData, "PrivacyGuardrail", "company-secrets.json")
	if got := legacyRulesFilePath(); got != want {
		t.Fatalf("legacyRulesFilePath() = %q, want %q", got, want)
	}
}

func TestResolvePackPathFallsBackWithoutPointer(t *testing.T) {
	programData := t.TempDir()
	t.Setenv("ProgramData", programData)

	got, err := resolvePackPath()
	if err != nil {
		t.Fatalf("resolvePackPath: %v", err)
	}
	if want := legacyRulesFilePath(); got != want {
		t.Fatalf("resolvePackPath() = %q, want %q", got, want)
	}
}

// installPackVersion stages a valid v2 pack in packs/<id>/<version>/.
func installPackVersion(t *testing.T, packID, version string) string {
	t.Helper()
	source := writeSignedPack(t, v2Pack(testKeyID, `{
		"id": "project",
		"name": "Project code",
		"pattern": "PRJ-[A-Z]+",
		"entityType": "PROJECT_CODE",
		"replacementTemplate": "PROJECT",
		"priority": 100,
		"enabled": true
	}`))
	dir := filepath.Join(packsDirectory(), packID, version)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		t.Fatalf("mkdir pack version: %v", err)
	}
	for _, ext := range []string{".json", ".sig"} {
		data, err := os.ReadFile(strings.TrimSuffix(source, ".json") + ext)
		if err != nil {
			t.Fatalf("read staged %s: %v", ext, err)
		}
		if err := os.WriteFile(filepath.Join(dir, "company-secrets"+ext), data, 0o600); err != nil {
			t.Fatalf("write staged %s: %v", ext, err)
		}
	}
	return dir
}

func writePackPointer(t *testing.T, content string) {
	t.Helper()
	if err := os.MkdirAll(packsDirectory(), 0o700); err != nil {
		t.Fatalf("mkdir packs: %v", err)
	}
	if err := os.WriteFile(currentPackPointerPath(), []byte(content), 0o600); err != nil {
		t.Fatalf("write pointer: %v", err)
	}
}

func TestResolvePackPathUsesCurrentPointer(t *testing.T) {
	t.Setenv("ProgramData", t.TempDir())
	dir := installPackVersion(t, "tenant-pack", "1.2.3")
	writePackPointer(t, `{"packId":"tenant-pack","version":"1.2.3"}`)

	got, err := resolvePackPath()
	if err != nil {
		t.Fatalf("resolvePackPath: %v", err)
	}
	if want := filepath.Join(dir, "company-secrets.json"); got != want {
		t.Fatalf("resolvePackPath() = %q, want %q", got, want)
	}
}

func TestResolvePackPathRejectsMalformedPointer(t *testing.T) {
	cases := map[string]string{
		"not json":          `{`,
		"traversal id":      `{"packId":"../../evil","version":"1.2.3"}`,
		"invalid version":   `{"packId":"tenant-pack","version":"..\\..\\evil"}`,
		"empty fields":      `{}`,
		"missing pack file": `{"packId":"tenant-pack","version":"9.9.9"}`,
	}
	for name, pointer := range cases {
		t.Run(name, func(t *testing.T) {
			t.Setenv("ProgramData", t.TempDir())
			writePackPointer(t, pointer)

			_, err := resolvePackPath()
			if err == nil {
				t.Fatal("expected a fail-closed error")
			}
			if code := codeOf(err); code != codePackMalformed && code != codePackMissing {
				t.Fatalf("codeOf(err) = %q, want malformed or missing", code)
			}
		})
	}
}

func TestFailedUpgradeKeepsPreviousPackActive(t *testing.T) {
	t.Setenv("ProgramData", t.TempDir())
	previous := installPackVersion(t, "tenant-pack", "1.0.0")
	writePackPointer(t, `{"packId":"tenant-pack","version":"1.0.0"}`)

	// A later upgrade stages 2.0.0 but never switches the pointer (the
	// installer's verify step failed, for example).
	installPackVersion(t, "tenant-pack", "2.0.0")

	got, err := resolvePackPath()
	if err != nil {
		t.Fatalf("resolvePackPath: %v", err)
	}
	if want := filepath.Join(previous, "company-secrets.json"); got != want {
		t.Fatalf("active pack = %q, want the previous %q", got, want)
	}
}

func TestPointerToTamperedPackFailsClosed(t *testing.T) {
	t.Setenv("ProgramData", t.TempDir())
	previous := installPackVersion(t, "tenant-pack", "1.0.0")
	writePackPointer(t, `{"packId":"tenant-pack","version":"1.0.0"}`)

	// Stage 2.0.0, then edit the bytes so the detached signature no longer
	// matches. The pointer is moved to it as if an upgrade had switched.
	dir := installPackVersion(t, "tenant-pack", "2.0.0")
	tampered := filepath.Join(dir, "company-secrets.json")
	data, err := os.ReadFile(tampered)
	if err != nil {
		t.Fatalf("read pack: %v", err)
	}
	if err := os.WriteFile(tampered, bytes.Replace(data, []byte(`"1.2.3"`), []byte(`"2.0.0"`), 1), 0o600); err != nil {
		t.Fatalf("tamper pack: %v", err)
	}
	writePackPointer(t, `{"packId":"tenant-pack","version":"2.0.0"}`)

	got := handleRequest(Request{Type: "GET_RULES"})
	if got.Success {
		t.Fatalf("expected the tampered pack to be rejected, got %+v", got)
	}
	if got.Code != codeSignatureInvalid {
		t.Fatalf("Code = %q, want %q", got.Code, codeSignatureInvalid)
	}
	// Fail closed: the host must not silently fall back to the previous
	// version behind the administrator's back.
	path, err := resolvePackPath()
	if err != nil || filepath.Dir(path) != dir {
		t.Fatalf("resolvePackPath() = %q, %v; want the pointed-at version %q", path, err, dir)
	}
	if previous == dir {
		t.Fatal("test setup error: versions share a directory")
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
	if got.Code != codePackMissing {
		t.Fatalf("Code = %q, want %q", got.Code, codePackMissing)
	}
}

func TestHandleRequestGetStatusForLegacyPack(t *testing.T) {
	programData := t.TempDir()
	t.Setenv("ProgramData", programData)
	rulesDir := filepath.Join(programData, "PrivacyGuardrail")
	if err := os.MkdirAll(rulesDir, 0o700); err != nil {
		t.Fatalf("mkdir rules dir: %v", err)
	}
	content := rulesJSON(t, []CompanySecretRule{
		{ID: "enabled", Pattern: "^A$", EntityType: "TICKET_ID", Enabled: true},
		{ID: "disabled", Pattern: "^B$", EntityType: "TICKET_ID", Enabled: false},
	})
	if err := os.WriteFile(filepath.Join(rulesDir, "company-secrets.json"), []byte(content), 0o600); err != nil {
		t.Fatalf("write rules file: %v", err)
	}

	got := handleRequest(Request{Type: "GET_STATUS"})
	if !got.Success || got.Status == nil {
		t.Fatalf("expected a status response, got %+v", got)
	}
	if got.Status.SignatureState != "unsigned-legacy" || got.Status.RuleCount != 1 {
		t.Fatalf("unexpected status: %+v", got.Status)
	}
	if got.Status.LastModified == "" {
		t.Fatal("expected the file modification time")
	}
}

func TestHandleRequestGetStatusReportsPackFailure(t *testing.T) {
	t.Setenv("ProgramData", t.TempDir())

	got := handleRequest(Request{Type: "GET_STATUS"})
	if !got.Success || got.Status == nil {
		t.Fatalf("status is still a successful diagnostic, got %+v", got)
	}
	if got.Status.Code != codePackMissing || got.Status.SignatureState != "invalid" {
		t.Fatalf("unexpected status: %+v", got.Status)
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
