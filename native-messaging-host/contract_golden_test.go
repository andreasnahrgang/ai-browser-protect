package main

import (
	"bytes"
	"crypto/ed25519"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"flag"
	"os"
	"path/filepath"
	"testing"

	"privacyguardrail/native-messaging-host/packs"
	"privacyguardrail/native-messaging-host/rules"
)

// The extension reads the host reply with its own normalizer. These goldens are
// the cross-language contract: the Go side writes them, the extension test in
// tests/background/host-contract.test.ts reads the same bytes. A rename or a
// dropped field on either side fails one of the two tests.
//
// Regenerate from the repository root with:
//
//	go test ./native-messaging-host -run ContractGolden -update
var updateContractGoldens = flag.Bool("update", false, "rewrite the host contract goldens")

const contractGoldenDir = "../packs/fixtures/contract"

// contractKeys are the reply fields the extension reads. Everything else the
// host adds stays out, so an unrelated field does not churn the golden.
var contractKeys = []string{
	"success",
	"error",
	"schemaVersion",
	"rules",
	"packId",
	"packVersion",
	"packPublisher",
	"packTenantId",
	"packSignatureState",
	"packMinExtensionVersion",
}

// contractView marshals the real Response, then keeps only the agreed keys.
// Filtering after marshaling means the keys come from the struct tags, so a
// renamed tag changes the golden instead of silently passing.
func contractView(t *testing.T, response Response) []byte {
	t.Helper()
	raw, err := json.Marshal(response)
	if err != nil {
		t.Fatalf("marshal response: %v", err)
	}
	var full map[string]json.RawMessage
	if err := json.Unmarshal(raw, &full); err != nil {
		t.Fatalf("unmarshal response: %v", err)
	}
	view := make(map[string]json.RawMessage, len(contractKeys))
	for _, key := range contractKeys {
		if value, ok := full[key]; ok {
			view[key] = value
		}
	}
	encoded, err := json.MarshalIndent(view, "", "  ")
	if err != nil {
		t.Fatalf("marshal contract view: %v", err)
	}
	return append(encoded, '\n')
}

func assertContractGolden(t *testing.T, name string, response Response) {
	t.Helper()
	got := contractView(t, response)
	path := filepath.Join(contractGoldenDir, name)

	if *updateContractGoldens {
		if err := os.MkdirAll(contractGoldenDir, 0o755); err != nil {
			t.Fatalf("mkdir %s: %v", contractGoldenDir, err)
		}
		if err := os.WriteFile(path, got, 0o644); err != nil {
			t.Fatalf("write golden %s: %v", path, err)
		}
		return
	}

	want, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read golden %s (regenerate with -update): %v", path, err)
	}
	if !bytes.Equal(got, want) {
		t.Fatalf("%s does not match the host reply\n--- got ---\n%s\n--- want ---\n%s", path, got, want)
	}
}

// pointAtPack serves the given pack file from a temp directory, with the trust
// root the repository ships.
func pointAtPack(t *testing.T, sourcePath, packName string) {
	t.Helper()
	packsDir := t.TempDir()
	for _, name := range []string{packName, packName + ".sig"} {
		raw, err := os.ReadFile(filepath.Join(sourcePath, name))
		if err != nil {
			t.Fatalf("read %s: %v", name, err)
		}
		if err := os.WriteFile(filepath.Join(packsDir, name), raw, 0o644); err != nil {
			t.Fatalf("write %s: %v", name, err)
		}
	}
	pointer := []byte(`{"pack":"` + packName + `"}`)
	if err := os.WriteFile(filepath.Join(packsDir, "active.json"), pointer, 0o644); err != nil {
		t.Fatalf("write active pointer: %v", err)
	}

	previousPacks, previousTrust := packDirOverride, trustRootDirOverride
	packDirOverride, trustRootDirOverride = packsDir, "trusted-keys"
	t.Cleanup(func() {
		packDirOverride, trustRootDirOverride = previousPacks, previousTrust
	})
}

func TestGetRulesStarterPackContractGolden(t *testing.T) {
	// The shipped starter pack is the artifact an operator actually deploys,
	// so the contract must hold for these exact bytes.
	pointAtPack(t, "../packs/starter", "company-secrets.json")

	response := handleRequest(Request{Type: "GET_RULES"}, testLogger())
	if !response.Success {
		t.Fatalf("GET_RULES failed: %s", response.Error)
	}
	assertContractGolden(t, "get-rules-starter.json", response)
}

// contractTenantPack is a signed pack with a fixed seed and a tenant id, so the
// golden is stable and covers the tenant and minimal-rule paths the starter
// pack does not exercise.
// serveContractPack signs the pack with a fixed test key, installs its trust
// root, and points the host at it. The fixed seed keeps the goldens stable.
func serveContractPack(t *testing.T, pack packs.Pack) {
	t.Helper()
	root := t.TempDir()
	packsDir := filepath.Join(root, "packs")
	trustRoot := filepath.Join(root, "trusted-keys")
	for _, dir := range []string{packsDir, trustRoot} {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatalf("mkdir %s: %v", dir, err)
		}
	}

	private := ed25519.NewKeyFromSeed(bytes.Repeat([]byte{0x42}, ed25519.SeedSize))
	public := private.Public().(ed25519.PublicKey)
	fingerprint := rules.KeyID(public)
	der, err := x509.MarshalPKIXPublicKey(public)
	if err != nil {
		t.Fatalf("marshal key: %v", err)
	}
	encodedKey := pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: der})
	if err := os.WriteFile(filepath.Join(trustRoot, fingerprint+".pub"), encodedKey, 0o644); err != nil {
		t.Fatalf("write key: %v", err)
	}

	pack.KeyID = fingerprint
	raw, err := json.MarshalIndent(pack, "", "  ")
	if err != nil {
		t.Fatalf("marshal pack: %v", err)
	}
	raw = append(raw, '\n')
	if err := os.WriteFile(filepath.Join(packsDir, "tenant.json"), raw, 0o644); err != nil {
		t.Fatalf("write pack: %v", err)
	}
	signature := rules.FormatSignature(fingerprint, ed25519.Sign(private, raw))
	if err := os.WriteFile(filepath.Join(packsDir, "tenant.json.sig"), []byte(signature), 0o644); err != nil {
		t.Fatalf("write signature: %v", err)
	}
	if err := os.WriteFile(filepath.Join(packsDir, "active.json"), []byte(`{"pack":"tenant.json"}`), 0o644); err != nil {
		t.Fatalf("write pointer: %v", err)
	}

	previousPacks, previousTrust := packDirOverride, trustRootDirOverride
	packDirOverride, trustRootDirOverride = packsDir, trustRoot
	t.Cleanup(func() {
		packDirOverride, trustRootDirOverride = previousPacks, previousTrust
	})
}

// contractTenantPack is a signed pack with a tenant id, so the golden covers
// the tenant and minimal-rule paths the starter pack does not exercise.
func contractTenantPack(t *testing.T) {
	t.Helper()
	serveContractPack(t, packs.Pack{
		SchemaVersion:       packs.SchemaVersion,
		PackID:              "contract-pack",
		PackVersion:         "1.0.0",
		Publisher:           "Contract Publisher",
		TenantID:            "contract-tenant",
		CreatedAt:           "2026-11-28T00:00:00Z",
		MinExtensionVersion: "0.5.0",
		Rules: []packs.Rule{
			{
				ID:                  "550e8400-e29b-41d4-a716-446655440001",
				Name:                "Project code",
				Pattern:             "PRJ-[A-Z]{3}",
				EntityType:          "PROJECT_CODE",
				Description:         "Project codes",
				ReplacementTemplate: "ANON_PROJECT_$1",
				Priority:            150,
				Enabled:             true,
				Severity:            "high",
			},
			{
				ID:                  "550e8400-e29b-41d4-a716-446655440002",
				Name:                "Ticket id",
				Pattern:             "INC-[0-9]{4}",
				EntityType:          "TICKET_ID",
				ReplacementTemplate: "ANON_TICKET",
				Priority:            150,
				Enabled:             true,
			},
		},
	})
}

func TestGetRulesTenantPackContractGolden(t *testing.T) {
	contractTenantPack(t)

	response := handleRequest(Request{Type: "GET_RULES"}, testLogger())
	if !response.Success {
		t.Fatalf("GET_RULES failed: %s", response.Error)
	}
	assertContractGolden(t, "get-rules-tenant.json", response)
}

func TestGetRulesLegacyContractGolden(t *testing.T) {
	withRulesFile(t, validRulesJSON)

	response := handleRequest(Request{Type: "GET_RULES"}, testLogger())
	if !response.Success {
		t.Fatalf("GET_RULES failed: %s", response.Error)
	}
	assertContractGolden(t, "get-rules-legacy.json", response)
}

func TestGetRulesRejectsADuplicateRuleIDContractGolden(t *testing.T) {
	// The extension rejects a bundle with a duplicate ID. Before this golden,
	// the host served such a pack and the extension dropped it without a code.
	rule := packs.Rule{
		ID:                  "project-code",
		Name:                "Project code",
		Pattern:             "PRJ-[A-Z]{3}",
		EntityType:          "PROJECT_CODE",
		ReplacementTemplate: "ANON_$1",
		Priority:            150,
		Enabled:             true,
	}
	serveContractPack(t, packs.Pack{
		SchemaVersion:       packs.SchemaVersion,
		PackID:              "contract-invalid-pack",
		PackVersion:         "1.0.0",
		Publisher:           "Contract Publisher",
		CreatedAt:           "2026-11-28T00:00:00Z",
		MinExtensionVersion: "0.5.0",
		Rules:               []packs.Rule{rule, rule},
	})

	response := handleRequest(Request{Type: "GET_RULES"}, testLogger())
	if response.Success {
		t.Fatal("GET_RULES served a pack with a duplicate rule id")
	}
	assertContractGolden(t, "get-rules-rejected.json", response)
}
