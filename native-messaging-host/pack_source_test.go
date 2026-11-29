package main

import (
	"crypto/ed25519"
	"crypto/rand"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"testing"

	"privacyguardrail/native-messaging-host/packs"
	"privacyguardrail/native-messaging-host/rules"
)

// withPack writes a signed pack and points the host at it.
func withPack(t *testing.T, packID string, ruleCount int) (packsDir, trustRoot string) {
	t.Helper()
	root := t.TempDir()
	packsDir = filepath.Join(root, "packs")
	trustRoot = filepath.Join(root, "trusted-keys")
	for _, dir := range []string{packsDir, trustRoot} {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatalf("mkdir %s: %v", dir, err)
		}
	}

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
	if err := os.WriteFile(filepath.Join(trustRoot, fingerprint+".pub"), encoded, 0o644); err != nil {
		t.Fatalf("write key: %v", err)
	}

	pack := packs.Pack{
		SchemaVersion:       packs.SchemaVersion,
		PackID:              packID,
		PackVersion:         "1.0.0",
		Publisher:           "Test Publisher",
		CreatedAt:           "2026-11-27T00:00:00Z",
		MinExtensionVersion: "0.5.0",
		KeyID:               fingerprint,
	}
	for index := 0; index < ruleCount; index++ {
		pack.Rules = append(pack.Rules, packs.Rule{
			ID:                  "550e8400-e29b-41d4-a716-44665544" + string(rune('0'+index)),
			Name:                "Test rule",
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
	if err := os.WriteFile(filepath.Join(packsDir, "tenant.json"), raw, 0o644); err != nil {
		t.Fatalf("write pack: %v", err)
	}
	signature := ed25519.Sign(private, raw)
	if err := os.WriteFile(filepath.Join(packsDir, "tenant.json.sig"), []byte(rules.FormatSignature(fingerprint, signature)), 0o644); err != nil {
		t.Fatalf("write signature: %v", err)
	}
	if err := os.WriteFile(filepath.Join(packsDir, "active.json"), []byte(`{"pack":"tenant.json"}`), 0o644); err != nil {
		t.Fatalf("write pointer: %v", err)
	}

	previousPacks := packDirOverride
	previousTrust := trustRootDirOverride
	packDirOverride = packsDir
	trustRootDirOverride = trustRoot
	t.Cleanup(func() {
		packDirOverride = previousPacks
		trustRootDirOverride = previousTrust
	})
	return packsDir, trustRoot
}

func TestGetRulesServesAVerifiedPack(t *testing.T) {
	withPack(t, "tenant-pack", 2)

	response := handleRequest(Request{Type: "GET_RULES"}, slog.New(slog.NewTextHandler(io.Discard, nil)))

	if !response.Success {
		t.Fatalf("response failed: %s", response.Error)
	}
	if response.RulesCount != 2 {
		t.Errorf("rules count = %d, want 2", response.RulesCount)
	}
	if response.PackID != "tenant-pack" {
		t.Errorf("pack id = %q, want tenant-pack", response.PackID)
	}
	if response.PackSignatureState != string(packs.StateVerified) {
		t.Errorf("signature state = %q, want %q", response.PackSignatureState, packs.StateVerified)
	}
	if !response.SignatureValid {
		t.Error("signature must be reported as valid")
	}
	if !response.SignatureRequired {
		t.Error("a pack must always require a signature")
	}
	if response.RulesHash == "" {
		t.Error("a pack must carry a hash so a rollout is visible")
	}
	if response.PackMinExtensionVersion != "0.5.0" {
		t.Errorf("min extension version = %q, want 0.5.0", response.PackMinExtensionVersion)
	}
}

func TestGetRulesFailsClosedWhenThePackDoesNotVerify(t *testing.T) {
	packsDir, _ := withPack(t, "tenant-pack", 1)

	// The pack bytes change after signing.
	path := filepath.Join(packsDir, "tenant.json")
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read pack: %v", err)
	}
	tampered := append([]byte{}, raw...)
	tampered[len(tampered)-2] = ' '
	if err := os.WriteFile(path, tampered, 0o644); err != nil {
		t.Fatalf("write tampered pack: %v", err)
	}

	response := handleRequest(Request{Type: "GET_RULES"}, slog.New(slog.NewTextHandler(io.Discard, nil)))

	if response.Success {
		t.Fatal("an unverified pack must not be served")
	}
	if response.Error == "" {
		t.Fatal("the failure must say why")
	}
}

func TestGetRulesFallsBackToTheLegacyRulesFileWithoutAPack(t *testing.T) {
	withRulesFile(t, validRulesJSON)

	response := handleRequest(Request{Type: "GET_RULES"}, slog.New(slog.NewTextHandler(io.Discard, nil)))

	if !response.Success {
		t.Fatalf("response failed: %s", response.Error)
	}
	if response.RulesCount != 1 {
		t.Errorf("rules count = %d, want 1", response.RulesCount)
	}
	if response.PackID != "" {
		t.Errorf("pack id = %q, want empty without a pack", response.PackID)
	}
}

// TestTheShippedStarterPackVerifiesAgainstTheShippedTrustRoot checks the two
// artifacts that leave this repository together: the starter pack an operator
// receives and the trust root the host reads. If either is regenerated without
// the other, this fails.
func TestTheShippedStarterPackVerifiesAgainstTheShippedTrustRoot(t *testing.T) {
	repository := ".."
	trustRoot := filepath.Join(repository, "native-messaging-host", "trusted-keys")
	packPath := filepath.Join(repository, "packs", "starter", "company-secrets.json")

	keys, err := packs.LoadTrustRoot(trustRoot)
	if err != nil {
		t.Fatalf("load trust root: %v", err)
	}
	revocations, err := packs.LoadRevocations(trustRoot)
	if err != nil {
		t.Fatalf("load revocations: %v", err)
	}
	loaded, err := packs.Load(packPath, keys, revocations)
	if err != nil {
		t.Fatalf("load starter pack: %v", err)
	}
	if loaded.SignatureState != packs.StateVerified {
		t.Errorf("signature state = %q, want %q", loaded.SignatureState, packs.StateVerified)
	}
	if loaded.Enabled != 10 {
		t.Errorf("enabled rules = %d, want 10", loaded.Enabled)
	}
	if loaded.Meta.PackID != "privacy-guardrail-starter" {
		t.Errorf("pack id = %q, want privacy-guardrail-starter", loaded.Meta.PackID)
	}
	if _, ok := keys[loaded.SignatureKeyID]; !ok {
		t.Errorf("the trust root does not hold the key %s the starter pack was signed with", loaded.SignatureKeyID)
	}
}
