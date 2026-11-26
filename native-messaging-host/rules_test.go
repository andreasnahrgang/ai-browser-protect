package main

import (
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const validRulesJSON = `{
  "schemaVersion": 2,
  "rules": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "pattern": "PRJ-[A-Z]{3}",
      "entityType": "PROJECT_CODE",
      "replacementTemplate": "ANON_PROJECT_$1",
      "priority": 150,
      "enabled": true,
      "source": "intune",
      "version": 1
    }
  ]
}`

func withRulesFile(t *testing.T, content string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "company-secrets.json")
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatalf("write rules: %v", err)
	}
	previous := rulesFileOverride
	rulesFileOverride = path
	t.Cleanup(func() { rulesFileOverride = previous })
	return path
}

func withPublicKey(t *testing.T, publicKey ed25519.PublicKey) {
	t.Helper()
	previous := rulesPublicKeyBase64
	rulesPublicKeyBase64 = base64.StdEncoding.EncodeToString(publicKey)
	t.Cleanup(func() { rulesPublicKeyBase64 = previous })
}

func signRules(t *testing.T, path string, privateKey ed25519.PrivateKey) {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read rules: %v", err)
	}
	signature := ed25519.Sign(privateKey, data)
	encoded := base64.StdEncoding.EncodeToString(signature) + "\n"
	if err := os.WriteFile(path+".sig", []byte(encoded), 0o600); err != nil {
		t.Fatalf("write signature: %v", err)
	}
}

func testLogger() *slog.Logger {
	return slog.New(slog.NewTextHandler(io.Discard, nil))
}

func TestLoadRulesMigratesV1Bundles(t *testing.T) {
	path := withRulesFile(t, `{
  "rules": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "pattern": "PRJ-[A-Z]{3}",
      "entityType": "PROJECT_CODE",
      "replacementTemplate": "ANON_PROJECT_$1",
      "priority": 150,
      "enabled": true,
      "source": "intune",
      "version": 1
    }
  ]
}`)

	loaded, err := loadRules(path)
	if err != nil {
		t.Fatalf("loadRules: %v", err)
	}
	if loaded.SchemaVersion != 2 {
		t.Fatalf("schemaVersion=%d, want 2", loaded.SchemaVersion)
	}
	if len(loaded.Rules) != 1 {
		t.Fatalf("rules=%d, want 1", len(loaded.Rules))
	}
}

func TestLoadRulesRejectsNewerSchemaVersions(t *testing.T) {
	path := withRulesFile(t, `{"schemaVersion": 3, "rules": []}`)
	if _, err := loadRules(path); err == nil {
		t.Fatal("expected schemaVersion 3 to be rejected")
	}
}

func TestLoadRulesAllowsUnsignedDevelopmentBuilds(t *testing.T) {
	path := withRulesFile(t, validRulesJSON)
	if previous := rulesPublicKeyBase64; previous != "" {
		rulesPublicKeyBase64 = ""
		t.Cleanup(func() { rulesPublicKeyBase64 = previous })
	}

	loaded, err := loadRules(path)
	if err != nil {
		t.Fatalf("loadRules: %v", err)
	}
	if len(loaded.Rules) != 1 || loaded.Skipped != 0 {
		t.Fatalf("rules=%d skipped=%d, want 1/0", len(loaded.Rules), loaded.Skipped)
	}
	if loaded.SignatureRequired {
		t.Fatal("signature must not be required without an embedded key")
	}
	if loaded.RulesHash == "" {
		t.Fatal("rules hash is empty")
	}
}

func TestLoadRulesVerifiesSignature(t *testing.T) {
	publicKey, privateKey, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatalf("generate key: %v", err)
	}
	withPublicKey(t, publicKey)
	path := withRulesFile(t, validRulesJSON)
	signRules(t, path, privateKey)

	loaded, err := loadRules(path)
	if err != nil {
		t.Fatalf("loadRules: %v", err)
	}
	if !loaded.SignatureRequired || !loaded.SignatureValid {
		t.Fatalf("required=%v valid=%v, want true/true", loaded.SignatureRequired, loaded.SignatureValid)
	}
	if loaded.Signature == "" {
		t.Fatal("signature is empty")
	}
}

func TestLoadRulesRejectsTamperedFile(t *testing.T) {
	publicKey, privateKey, _ := ed25519.GenerateKey(rand.Reader)
	withPublicKey(t, publicKey)
	path := withRulesFile(t, validRulesJSON)
	signRules(t, path, privateKey)

	if err := os.WriteFile(path, []byte(validRulesJSON+" "), 0o600); err != nil {
		t.Fatalf("tamper: %v", err)
	}

	_, err := loadRules(path)
	if err == nil || !strings.Contains(err.Error(), "signature is invalid") {
		t.Fatalf("err = %v, want signature invalid", err)
	}
}

func TestLoadRulesRejectsMissingSignature(t *testing.T) {
	publicKey, _, _ := ed25519.GenerateKey(rand.Reader)
	withPublicKey(t, publicKey)
	path := withRulesFile(t, validRulesJSON)

	_, err := loadRules(path)
	if err == nil || !strings.Contains(err.Error(), "signature required but missing") {
		t.Fatalf("err = %v, want missing signature", err)
	}
}

func TestLoadRulesRejectsMalformedSignature(t *testing.T) {
	publicKey, _, _ := ed25519.GenerateKey(rand.Reader)
	withPublicKey(t, publicKey)
	path := withRulesFile(t, validRulesJSON)
	if err := os.WriteFile(path+".sig", []byte("not-base64"), 0o600); err != nil {
		t.Fatalf("write signature: %v", err)
	}

	_, err := loadRules(path)
	if err == nil || !strings.Contains(err.Error(), "not valid base64") {
		t.Fatalf("err = %v, want base64 error", err)
	}
}

func TestLoadRulesSkipsDisabledAndInvalidRules(t *testing.T) {
	path := withRulesFile(t, `{
      "rules": [
        {"id": "550e8400-e29b-41d4-a716-446655440001", "pattern": "A", "entityType": "PROJECT_CODE", "replacementTemplate": "X", "priority": 150, "enabled": false, "source": "intune", "version": 1},
        {"id": "550e8400-e29b-41d4-a716-446655440002", "pattern": "(", "entityType": "PROJECT_CODE", "replacementTemplate": "X", "priority": 150, "enabled": true, "source": "intune", "version": 1},
        {"id": "550e8400-e29b-41d4-a716-446655440003", "pattern": "A", "entityType": "NOPE", "replacementTemplate": "X", "priority": 150, "enabled": true, "source": "intune", "version": 1},
        {"id": "550e8400-e29b-41d4-a716-446655440004", "pattern": "A", "entityType": "PROJECT_CODE", "replacementTemplate": "X", "priority": 5, "enabled": true, "source": "intune", "version": 1}
      ]
    }`)

	loaded, err := loadRules(path)
	if err != nil {
		t.Fatalf("loadRules: %v", err)
	}
	if len(loaded.Rules) != 0 {
		t.Fatalf("rules = %d, want 0", len(loaded.Rules))
	}
	if loaded.Skipped != 4 {
		t.Fatalf("skipped = %d, want 4", loaded.Skipped)
	}
}

func TestHandleRequestGetRules(t *testing.T) {
	withRulesFile(t, validRulesJSON)
	if previous := rulesPublicKeyBase64; previous != "" {
		rulesPublicKeyBase64 = ""
		t.Cleanup(func() { rulesPublicKeyBase64 = previous })
	}

	response := handleRequest(Request{Type: "GET_RULES"}, testLogger())

	if !response.Success || response.RulesCount != 1 || len(response.Rules) != 1 {
		t.Fatalf("unexpected response: %+v", response)
	}
	if response.RulesHash == "" {
		t.Fatal("rules hash is empty")
	}
}

func TestHandleRequestHealth(t *testing.T) {
	withRulesFile(t, validRulesJSON)
	if previous := rulesPublicKeyBase64; previous != "" {
		rulesPublicKeyBase64 = ""
		t.Cleanup(func() { rulesPublicKeyBase64 = previous })
	}

	response := handleRequest(Request{Type: "HEALTH"}, testLogger())

	if !response.Success || !response.RulesLoaded || response.RulesCount != 1 {
		t.Fatalf("unexpected health response: %+v", response)
	}
}

func TestHandleRequestHealthReportsMissingRules(t *testing.T) {
	previous := rulesFileOverride
	rulesFileOverride = filepath.Join(t.TempDir(), "missing.json")
	t.Cleanup(func() { rulesFileOverride = previous })

	response := handleRequest(Request{Type: "HEALTH"}, testLogger())

	if response.Success || response.RulesLoaded {
		t.Fatalf("unexpected health response: %+v", response)
	}
	if response.Error == "" {
		t.Fatal("health error is empty")
	}
}

func TestHandleRequestRejectsUnsupportedVersion(t *testing.T) {
	response := handleRequest(Request{ProtocolVersion: protocolVersion + 1, Type: "PING"}, testLogger())
	if response.Success {
		t.Fatalf("unexpected success: %+v", response)
	}
}

func TestHandleRequestRejectsUnknownType(t *testing.T) {
	response := handleRequest(Request{Type: "NOPE"}, testLogger())
	if response.Success || response.Error == "" {
		t.Fatalf("unexpected response: %+v", response)
	}
}

func TestHandleRequestPing(t *testing.T) {
	response := handleRequest(Request{Type: "PING"}, testLogger())
	if !response.Success || response.HostVersion == "" {
		t.Fatalf("unexpected response: %+v", response)
	}
}
