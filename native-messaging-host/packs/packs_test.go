package packs

import (
	"crypto/ed25519"
	"crypto/rand"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"privacyguardrail/native-messaging-host/rules"
)

// testKey writes a public key into a trust root directory under its
// fingerprint and returns the fingerprint plus the private key.
func testKey(t *testing.T, dir string) (string, ed25519.PrivateKey) {
	t.Helper()
	public, private, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatalf("generate key: %v", err)
	}
	der, err := x509.MarshalPKIXPublicKey(public)
	if err != nil {
		t.Fatalf("marshal key: %v", err)
	}
	fingerprint := rules.KeyID(public)
	encoded := pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: der})
	if err := os.WriteFile(filepath.Join(dir, fingerprint+".pub"), encoded, 0o644); err != nil {
		t.Fatalf("write key: %v", err)
	}
	return fingerprint, private
}

// writePack writes a pack with the given key id and signs it over its exact
// bytes.
func writePack(t *testing.T, dir, name, keyID, packID string, ruleCount int, private ed25519.PrivateKey) string {
	t.Helper()
	pack := Pack{
		SchemaVersion:       SchemaVersion,
		PackID:              packID,
		PackVersion:         "1.0.0",
		Publisher:           "Test Publisher",
		CreatedAt:           "2026-11-27T00:00:00Z",
		MinExtensionVersion: "0.5.0",
		KeyID:               keyID,
	}
	for index := 0; index < ruleCount; index++ {
		pack.Rules = append(pack.Rules, Rule{
			ID:                  "rule-" + string(rune('a'+index)),
			Name:                "Rule " + string(rune('a'+index)),
			Pattern:             "PRJ-[A-Z]{3}-[0-9]{4}",
			EntityType:          "PROJECT_CODE",
			ReplacementTemplate: "ANON_PROJECT_$1",
			Priority:            150,
			Enabled:             true,
		})
	}
	raw, err := json.MarshalIndent(pack, "", "  ")
	if err != nil {
		t.Fatalf("marshal pack: %v", err)
	}
	raw = append(raw, '\n')
	path := filepath.Join(dir, name)
	if err := os.WriteFile(path, raw, 0o644); err != nil {
		t.Fatalf("write pack: %v", err)
	}
	signature := ed25519.Sign(private, raw)
	if err := os.WriteFile(path+".sig", []byte(rules.FormatSignature(keyID, signature)), 0o644); err != nil {
		t.Fatalf("write signature: %v", err)
	}
	return path
}

func TestLoadVerifiesASignedPack(t *testing.T) {
	dir := t.TempDir()
	trustRoot := filepath.Join(dir, "trusted-keys")
	if err := os.MkdirAll(trustRoot, 0o755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	keyID, private := testKey(t, trustRoot)
	packPath := writePack(t, dir, "tenant.json", keyID, "tenant-pack", 2, private)

	keys, err := LoadTrustRoot(trustRoot)
	if err != nil {
		t.Fatalf("load trust root: %v", err)
	}
	revocations, err := LoadRevocations(trustRoot)
	if err != nil {
		t.Fatalf("load revocations: %v", err)
	}

	loaded, err := Load(packPath, keys, revocations)
	if err != nil {
		t.Fatalf("load pack: %v", err)
	}
	if loaded.SignatureState != StateVerified {
		t.Errorf("signature state = %q, want %q", loaded.SignatureState, StateVerified)
	}
	if loaded.Enabled != 2 || loaded.Disabled != 0 {
		t.Errorf("enabled/disabled = %d/%d, want 2/0", loaded.Enabled, loaded.Disabled)
	}
	if loaded.Meta.PackID != "tenant-pack" {
		t.Errorf("pack id = %q, want tenant-pack", loaded.Meta.PackID)
	}
	if loaded.SignatureKeyID != keyID {
		t.Errorf("key id = %q, want %q", loaded.SignatureKeyID, keyID)
	}
	if bundle := loaded.ToBundle(); len(bundle.Rules) != 2 {
		t.Errorf("bundle rules = %d, want 2", len(bundle.Rules))
	}
}

func TestLoadRejectsAMissingSignature(t *testing.T) {
	dir := t.TempDir()
	trustRoot := filepath.Join(dir, "trusted-keys")
	if err := os.MkdirAll(trustRoot, 0o755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	keyID, private := testKey(t, trustRoot)
	packPath := writePack(t, dir, "tenant.json", keyID, "tenant-pack", 1, private)
	if err := os.Remove(packPath + ".sig"); err != nil {
		t.Fatalf("remove signature: %v", err)
	}

	keys, _ := LoadTrustRoot(trustRoot)
	_, err := Load(packPath, keys, Revocations{})
	if CodeOf(err) != CodeSignatureMissing {
		t.Fatalf("code = %q, want %q (err %v)", CodeOf(err), CodeSignatureMissing, err)
	}
}

func TestLoadRejectsTamperedBytes(t *testing.T) {
	dir := t.TempDir()
	trustRoot := filepath.Join(dir, "trusted-keys")
	if err := os.MkdirAll(trustRoot, 0o755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	keyID, private := testKey(t, trustRoot)
	packPath := writePack(t, dir, "tenant.json", keyID, "tenant-pack", 1, private)

	raw, err := os.ReadFile(packPath)
	if err != nil {
		t.Fatalf("read pack: %v", err)
	}
	tampered := strings.Replace(string(raw), "PRJ-[A-Z]{3}-[0-9]{4}", "PRJ-[A-Z]{3}-[0-9]{5}", 1)
	if err := os.WriteFile(packPath, []byte(tampered), 0o644); err != nil {
		t.Fatalf("write tampered pack: %v", err)
	}

	keys, _ := LoadTrustRoot(trustRoot)
	_, err = Load(packPath, keys, Revocations{})
	if CodeOf(err) != CodeSignatureInvalid {
		t.Fatalf("code = %q, want %q (err %v)", CodeOf(err), CodeSignatureInvalid, err)
	}
}

func TestLoadRejectsAnUnknownKey(t *testing.T) {
	dir := t.TempDir()
	trustRoot := filepath.Join(dir, "trusted-keys")
	if err := os.MkdirAll(trustRoot, 0o755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	keyID, private := testKey(t, trustRoot)
	packPath := writePack(t, dir, "tenant.json", keyID, "tenant-pack", 1, private)

	keys, _ := LoadTrustRoot(trustRoot)
	// A trust root that does not hold the pack's key.
	empty := map[string]ed25519.PublicKey{}
	_ = keys
	_, err := Load(packPath, empty, Revocations{})
	if CodeOf(err) != CodeKeyUnknown {
		t.Fatalf("code = %q, want %q (err %v)", CodeOf(err), CodeKeyUnknown, err)
	}
}

func TestLoadRejectsARevokedKey(t *testing.T) {
	dir := t.TempDir()
	trustRoot := filepath.Join(dir, "trusted-keys")
	if err := os.MkdirAll(trustRoot, 0o755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	keyID, private := testKey(t, trustRoot)
	packPath := writePack(t, dir, "tenant.json", keyID, "tenant-pack", 1, private)

	keys, _ := LoadTrustRoot(trustRoot)
	_, err := Load(packPath, keys, Revocations{KeyIDs: []string{keyID}})
	if CodeOf(err) != CodeRevoked {
		t.Fatalf("code = %q, want %q (err %v)", CodeOf(err), CodeRevoked, err)
	}
}

func TestLoadRejectsARevokedPack(t *testing.T) {
	dir := t.TempDir()
	trustRoot := filepath.Join(dir, "trusted-keys")
	if err := os.MkdirAll(trustRoot, 0o755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	keyID, private := testKey(t, trustRoot)
	packPath := writePack(t, dir, "tenant.json", keyID, "tenant-pack", 1, private)

	keys, _ := LoadTrustRoot(trustRoot)
	_, err := Load(packPath, keys, Revocations{PackIDs: []string{"tenant-pack"}})
	if CodeOf(err) != CodeRevoked {
		t.Fatalf("code = %q, want %q (err %v)", CodeOf(err), CodeRevoked, err)
	}
}

func TestLoadRejectsAMalformedPack(t *testing.T) {
	dir := t.TempDir()
	trustRoot := filepath.Join(dir, "trusted-keys")
	if err := os.MkdirAll(trustRoot, 0o755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	keyID, private := testKey(t, trustRoot)
	packPath := filepath.Join(dir, "broken.json")
	if err := os.WriteFile(packPath, []byte("{not json"), 0o644); err != nil {
		t.Fatalf("write pack: %v", err)
	}
	signature := ed25519.Sign(private, []byte("{not json"))
	if err := os.WriteFile(packPath+".sig", []byte(rules.FormatSignature(keyID, signature)), 0o644); err != nil {
		t.Fatalf("write signature: %v", err)
	}

	keys, _ := LoadTrustRoot(trustRoot)
	_, err := Load(packPath, keys, Revocations{})
	if CodeOf(err) != CodeMalformed {
		t.Fatalf("code = %q, want %q (err %v)", CodeOf(err), CodeMalformed, err)
	}
}

func TestLoadRejectsAnUnsupportedSchemaVersion(t *testing.T) {
	dir := t.TempDir()
	trustRoot := filepath.Join(dir, "trusted-keys")
	if err := os.MkdirAll(trustRoot, 0o755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	keyID, private := testKey(t, trustRoot)
	packPath := filepath.Join(dir, "future.json")
	raw := []byte(`{"schemaVersion":99,"packId":"p","packVersion":"1.0.0","publisher":"x","createdAt":"2026-11-27","minExtensionVersion":"0.5.0","keyId":"` + keyID + `","rules":[]}`)
	if err := os.WriteFile(packPath, raw, 0o644); err != nil {
		t.Fatalf("write pack: %v", err)
	}
	signature := ed25519.Sign(private, raw)
	if err := os.WriteFile(packPath+".sig", []byte(rules.FormatSignature(keyID, signature)), 0o644); err != nil {
		t.Fatalf("write signature: %v", err)
	}

	keys, _ := LoadTrustRoot(trustRoot)
	_, err := Load(packPath, keys, Revocations{})
	if CodeOf(err) != CodeUnsupported {
		t.Fatalf("code = %q, want %q (err %v)", CodeOf(err), CodeUnsupported, err)
	}
}

func TestLoadRejectsAPatternBeyondTheLimit(t *testing.T) {
	dir := t.TempDir()
	trustRoot := filepath.Join(dir, "trusted-keys")
	if err := os.MkdirAll(trustRoot, 0o755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	keyID, private := testKey(t, trustRoot)
	packPath := filepath.Join(dir, "long.json")
	pack := Pack{
		SchemaVersion:       SchemaVersion,
		PackID:              "tenant-pack",
		PackVersion:         "1.0.0",
		Publisher:           "Test Publisher",
		CreatedAt:           "2026-11-27",
		MinExtensionVersion: "0.5.0",
		KeyID:               keyID,
		Rules: []Rule{{
			ID:         "rule-a",
			Name:       "Rule a",
			Pattern:    strings.Repeat("A", MaxPackPatternLength+1),
			EntityType: "PROJECT_CODE",
			Enabled:    true,
		}},
	}
	raw, _ := json.Marshal(pack)
	if err := os.WriteFile(packPath, raw, 0o644); err != nil {
		t.Fatalf("write pack: %v", err)
	}
	signature := ed25519.Sign(private, raw)
	if err := os.WriteFile(packPath+".sig", []byte(rules.FormatSignature(keyID, signature)), 0o644); err != nil {
		t.Fatalf("write signature: %v", err)
	}

	keys, _ := LoadTrustRoot(trustRoot)
	_, err := Load(packPath, keys, Revocations{})
	if CodeOf(err) != CodeMalformed {
		t.Fatalf("code = %q, want %q (err %v)", CodeOf(err), CodeMalformed, err)
	}
}

func TestLoadRejectsASignatureNamingAnotherKey(t *testing.T) {
	dir := t.TempDir()
	trustRoot := filepath.Join(dir, "trusted-keys")
	if err := os.MkdirAll(trustRoot, 0o755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	keyID, private := testKey(t, trustRoot)
	packPath := writePack(t, dir, "tenant.json", keyID, "tenant-pack", 1, private)

	// The pack names the trusted key, the signature names a different one.
	other, otherPrivate, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatalf("generate key: %v", err)
	}
	raw, _ := os.ReadFile(packPath)
	signature := ed25519.Sign(otherPrivate, raw)
	if err := os.WriteFile(packPath+".sig", []byte(rules.FormatSignature(rules.KeyID(other), signature)), 0o644); err != nil {
		t.Fatalf("write signature: %v", err)
	}

	keys, _ := LoadTrustRoot(trustRoot)
	_, err = Load(packPath, keys, Revocations{})
	if CodeOf(err) != CodeSignatureInvalid {
		t.Fatalf("code = %q, want %q (err %v)", CodeOf(err), CodeSignatureInvalid, err)
	}
}

func TestLoadTrustRootRejectsAKeyNamedBySomethingElse(t *testing.T) {
	dir := t.TempDir()
	public, _, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatalf("generate key: %v", err)
	}
	der, _ := x509.MarshalPKIXPublicKey(public)
	encoded := pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: der})
	// The file name is not the key's fingerprint.
	if err := os.WriteFile(filepath.Join(dir, strings.Repeat("a", 32)+".pub"), encoded, 0o644); err != nil {
		t.Fatalf("write key: %v", err)
	}
	if _, err := LoadTrustRoot(dir); err == nil {
		t.Fatal("expected a trust root error for a misnamed key")
	}
}

func TestLoadTrustRootRejectsANonEd25519Key(t *testing.T) {
	dir := t.TempDir()
	encoded := pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: []byte{0x30, 0x03, 0x02, 0x01, 0x00}})
	if err := os.WriteFile(filepath.Join(dir, strings.Repeat("a", 32)+".pub"), encoded, 0o644); err != nil {
		t.Fatalf("write key: %v", err)
	}
	if _, err := LoadTrustRoot(dir); err == nil {
		t.Fatal("expected a trust root error for a key that is not Ed25519")
	}
}

func TestLoadTrustRootWithoutDirectoryIsEmpty(t *testing.T) {
	keys, err := LoadTrustRoot(filepath.Join(t.TempDir(), "absent"))
	if err != nil {
		t.Fatalf("load trust root: %v", err)
	}
	if len(keys) != 0 {
		t.Errorf("keys = %d, want 0", len(keys))
	}
}

func TestLoadRevocationsTreatsAMissingFileAsNothingRevoked(t *testing.T) {
	revocations, err := LoadRevocations(t.TempDir())
	if err != nil {
		t.Fatalf("load revocations: %v", err)
	}
	if revocations.Contains("some-key", "some-pack") {
		t.Error("a missing revocation list must revoke nothing")
	}
}

func TestLoadRevocationsFailsClosedOnAMalformedFile(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "revoked.json"), []byte("{not json"), 0o644); err != nil {
		t.Fatalf("write revocation list: %v", err)
	}
	if _, err := LoadRevocations(dir); err == nil {
		t.Fatal("expected an error for a malformed revocation list")
	}
}

func TestResolveActivePack(t *testing.T) {
	dir := t.TempDir()
	path, err := ResolveActivePack(dir)
	if err != nil {
		t.Fatalf("resolve: %v", err)
	}
	if path != "" {
		t.Errorf("path = %q, want empty without a pointer", path)
	}

	if err := os.WriteFile(filepath.Join(dir, "active.json"), []byte(`{"pack":"tenant-1.json"}`), 0o644); err != nil {
		t.Fatalf("write pointer: %v", err)
	}
	path, err = ResolveActivePack(dir)
	if err != nil {
		t.Fatalf("resolve: %v", err)
	}
	if path != filepath.Join(dir, "tenant-1.json") {
		t.Errorf("path = %q, want %q", path, filepath.Join(dir, "tenant-1.json"))
	}
}

func TestResolveActivePackRejectsAPathOutsideTheDirectory(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "active.json"), []byte(`{"pack":"../escape.json"}`), 0o644); err != nil {
		t.Fatalf("write pointer: %v", err)
	}
	if _, err := ResolveActivePack(dir); err == nil {
		t.Fatal("expected an error for a pointer outside the packs directory")
	}
}

func TestToBundleCarriesSeverity(t *testing.T) {
	loaded := Loaded{Rules: []Rule{{
		ID:           "rule-a",
		Name:         "Rule A",
		Pattern:      "PRJ-[A-Z]{3}",
		EntityType:   "PROJECT_CODE",
		Priority:     150,
		Enabled:      true,
		Severity:     "high",
		DisplayLabel: "Project code",
	}}}

	bundle := loaded.ToBundle()
	if len(bundle.Rules) != 1 || bundle.Rules[0].Severity != "high" {
		t.Fatalf("severity did not survive ToBundle: %+v", bundle.Rules)
	}
	if bundle.Rules[0].DisplayLabel != "Project code" {
		t.Fatalf("displayLabel did not survive ToBundle: %+v", bundle.Rules)
	}
}

func TestToBundleSetsAVersionTheExtensionAccepts(t *testing.T) {
	// The extension rejects a rule whose version is below 1, and a zero here
	// made every served pack unapplicable without any visible error.
	loaded := Loaded{Rules: []Rule{{
		ID:         "rule-a",
		Name:       "Rule A",
		Pattern:    "PRJ-[A-Z]{3}",
		EntityType: "PROJECT_CODE",
		Priority:   150,
		Enabled:    true,
	}}}

	bundle := loaded.ToBundle()
	if len(bundle.Rules) != 1 || bundle.Rules[0].Version < 1 {
		t.Fatalf("version must be at least 1: %+v", bundle.Rules)
	}
}

func TestValidateRulesRejectsAnUnknownSeverity(t *testing.T) {
	_, _, err := validateRules([]Rule{{
		ID:                  "rule-a",
		Name:                "Rule A",
		Pattern:             "PRJ-[A-Z]{3}",
		EntityType:          "PROJECT_CODE",
		ReplacementTemplate: "ANON_PROJECT_$1",
		Priority:            150,
		Enabled:             true,
		Severity:            "critical",
	}})
	if CodeOf(err) != CodeMalformed {
		t.Fatalf("code = %q, want %q (err %v)", CodeOf(err), CodeMalformed, err)
	}
}

func TestValidateRulesRejectsARuleWithoutReplacementTemplate(t *testing.T) {
	// The extension rejects such a rule, and an empty replacement would delete
	// the match. Refuse the pack at load time instead of serving a rule that
	// never applies.
	_, _, err := validateRules([]Rule{{
		ID:         "rule-a",
		Name:       "Rule A",
		Pattern:    "PRJ-[A-Z]{3}",
		EntityType: "PROJECT_CODE",
		Priority:   150,
		Enabled:    true,
	}})
	if CodeOf(err) != CodeMalformed {
		t.Fatalf("code = %q, want %q (err %v)", CodeOf(err), CodeMalformed, err)
	}
	if !strings.Contains(err.Error(), "replacementTemplate") {
		t.Fatalf("error should name the field: %v", err)
	}
}

func validPackRule() Rule {
	return Rule{
		ID:                  "rule-a",
		Name:                "Rule A",
		Pattern:             `PRJ-[A-Z]{3}`,
		EntityType:          "PROJECT_CODE",
		ReplacementTemplate: "ANON_$1",
		Priority:            150,
		Enabled:             true,
	}
}

func TestValidateRulesRejectsRulesTheExtensionWouldDrop(t *testing.T) {
	cases := map[string]func(*Rule){
		"empty pattern":       func(r *Rule) { r.Pattern = "" },
		"invalid pattern":     func(r *Rule) { r.Pattern = "PRJ-(" },
		"unknown entity type": func(r *Rule) { r.EntityType = "NOPE" },
		"priority below 100":  func(r *Rule) { r.Priority = 50 },
		"invalid id":          func(r *Rule) { r.ID = "Rule A" },
		"missing name":        func(r *Rule) { r.Name = "" },
		"long name":           func(r *Rule) { r.Name = strings.Repeat("a", MaxNameLength+1) },
	}
	for name, mutate := range cases {
		rule := validPackRule()
		mutate(&rule)
		if _, _, err := validateRules([]Rule{rule}); CodeOf(err) != CodeMalformed {
			t.Errorf("%s: code = %q, want %q (err %v)", name, CodeOf(err), CodeMalformed, err)
		}
	}
	if _, _, err := validateRules([]Rule{validPackRule()}); err != nil {
		t.Fatalf("valid rule rejected: %v", err)
	}
}

func TestValidateRulesRejectsADuplicateID(t *testing.T) {
	rule := validPackRule()
	_, _, err := validateRules([]Rule{rule, rule})
	if CodeOf(err) != CodeMalformed {
		t.Fatalf("code = %q, want %q (err %v)", CodeOf(err), CodeMalformed, err)
	}
	if !strings.Contains(err.Error(), "duplicated") {
		t.Fatalf("error should name the duplicate: %v", err)
	}
}

func TestValidateRulesEnforcesContextAndAllowlist(t *testing.T) {
	base := Rule{
		ID:                  "rule-a",
		Name:                "Rule A",
		Pattern:             "PRJ-[A-Z]{3}",
		EntityType:          "PROJECT_CODE",
		ReplacementTemplate: "ANON_PROJECT_$1",
		Priority:            150,
		Enabled:             true,
	}

	withContext := base
	withContext.Context = &rules.RuleContext{Keywords: []string{"project"}, Window: 40}
	if _, _, err := validateRules([]Rule{withContext}); err != nil {
		t.Fatalf("context: valid rule rejected: %v", err)
	}

	withAllowlist := base
	withAllowlist.Allowlist = []string{"PRJ-TEST"}
	if _, _, err := validateRules([]Rule{withAllowlist}); err != nil {
		t.Fatalf("allowlist: valid rule rejected: %v", err)
	}

	badWindow := base
	badWindow.Context = &rules.RuleContext{Keywords: []string{"project"}, Window: 0}
	if _, _, err := validateRules([]Rule{badWindow}); CodeOf(err) != CodeMalformed {
		t.Fatalf("window 0: code = %q, want %q (err %v)", CodeOf(err), CodeMalformed, err)
	}

	noKeywords := base
	noKeywords.Context = &rules.RuleContext{Keywords: nil, Window: 40}
	if _, _, err := validateRules([]Rule{noKeywords}); CodeOf(err) != CodeMalformed {
		t.Fatalf("no keywords: code = %q, want %q (err %v)", CodeOf(err), CodeMalformed, err)
	}

	emptyAllowlist := base
	emptyAllowlist.Allowlist = []string{""}
	if _, _, err := validateRules([]Rule{emptyAllowlist}); CodeOf(err) != CodeMalformed {
		t.Fatalf("empty allowlist entry: code = %q, want %q (err %v)", CodeOf(err), CodeMalformed, err)
	}
}

func TestLoadAcceptsAnAllowlistInAVerifiedPack(t *testing.T) {
	dir := t.TempDir()
	trustRoot := filepath.Join(dir, "trusted-keys")
	if err := os.MkdirAll(trustRoot, 0o755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	keyID, private := testKey(t, trustRoot)

	pack := Pack{
		SchemaVersion:       SchemaVersion,
		PackID:              "reserved-pack",
		PackVersion:         "1.0.0",
		Publisher:           "Test Publisher",
		CreatedAt:           "2026-11-27T00:00:00Z",
		MinExtensionVersion: "0.5.0",
		KeyID:               keyID,
		Rules: []Rule{{
			ID:                  "rule-a",
			Name:                "Rule A",
			Pattern:             "PRJ-[A-Z]{3}",
			EntityType:          "PROJECT_CODE",
			ReplacementTemplate: "ANON_PROJECT_$1",
			Priority:            150,
			Enabled:             true,
			Allowlist:           []string{"PRJ-TEST"},
		}},
	}
	raw, err := json.MarshalIndent(pack, "", "  ")
	if err != nil {
		t.Fatalf("marshal pack: %v", err)
	}
	raw = append(raw, '\n')
	path := filepath.Join(dir, "reserved.json")
	if err := os.WriteFile(path, raw, 0o644); err != nil {
		t.Fatalf("write pack: %v", err)
	}
	signature := []byte(rules.FormatSignature(keyID, ed25519.Sign(private, raw)))
	if err := os.WriteFile(path+".sig", signature, 0o644); err != nil {
		t.Fatalf("write signature: %v", err)
	}

	keys, err := LoadTrustRoot(trustRoot)
	if err != nil {
		t.Fatalf("load trust root: %v", err)
	}
	loaded, err := Load(path, keys, Revocations{})
	if err != nil {
		t.Fatalf("load pack: %v", err)
	}
	bundle := loaded.ToBundle()
	if len(bundle.Rules) != 1 || bundle.Rules[0].Allowlist == nil {
		t.Fatalf("allowlist did not survive ToBundle: %+v", bundle.Rules)
	}
}
