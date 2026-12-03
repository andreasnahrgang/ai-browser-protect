package main

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

const starterPackPath = "../packs/starter/company-secrets.json"
const starterTrustRoot = "trusted-keys"

func decodeVerifyOutput(t *testing.T, out *bytes.Buffer) verifySummary {
	t.Helper()
	var summary verifySummary
	if err := json.Unmarshal(out.Bytes(), &summary); err != nil {
		t.Fatalf("the verify output is not valid JSON: %v\noutput: %s", err, out.String())
	}
	return summary
}

func TestVerifyAcceptsTheStarterPack(t *testing.T) {
	var out bytes.Buffer
	code := runVerify([]string{"-keys", starterTrustRoot, starterPackPath}, &out)

	if code != 0 {
		t.Fatalf("expected exit 0 for the starter pack, got %d: %s", code, out.String())
	}
	summary := decodeVerifyOutput(t, &out)
	if !summary.Valid {
		t.Fatalf("expected the starter pack to be valid: %+v", summary)
	}
	if summary.PackID != "privacy-guardrail-starter" {
		t.Fatalf("unexpected pack id %q", summary.PackID)
	}
	if summary.KeyID != "8c5693fbc5e36679624d2c36c5e5a559" {
		t.Fatalf("unexpected key id %q", summary.KeyID)
	}
	if summary.SignatureState != "verified" {
		t.Fatalf("unexpected signature state %q", summary.SignatureState)
	}
}

func TestVerifyRejectsTamperedPackBytes(t *testing.T) {
	dir := t.TempDir()
	tampered := filepath.Join(dir, "company-secrets.json")
	original, err := os.ReadFile(starterPackPath)
	if err != nil {
		t.Fatalf("cannot read the starter pack: %v", err)
	}
	// Trailing whitespace keeps the JSON valid but changes the signed bytes.
	if err := os.WriteFile(tampered, append(original, ' '), 0o600); err != nil {
		t.Fatalf("cannot write the tampered pack: %v", err)
	}
	if err := os.WriteFile(tampered+".sig", mustReadFile(t, starterPackPath+".sig"), 0o600); err != nil {
		t.Fatalf("cannot stage the signature: %v", err)
	}

	var out bytes.Buffer
	code := runVerify([]string{"-keys", starterTrustRoot, tampered}, &out)

	if code != 1 {
		t.Fatalf("expected exit 1 for tampered bytes, got %d: %s", code, out.String())
	}
	summary := decodeVerifyOutput(t, &out)
	if summary.Valid {
		t.Fatalf("tampered bytes must not verify: %+v", summary)
	}
	if want := "PACK_SIGNATURE_INVALID"; !bytes.Contains([]byte(summary.Error), []byte(want)) {
		t.Fatalf("expected a %s rejection, got %q", want, summary.Error)
	}
}

func TestVerifyRejectsAnUnknownTrustRoot(t *testing.T) {
	empty := t.TempDir()

	var out bytes.Buffer
	code := runVerify([]string{"-keys", empty, starterPackPath}, &out)

	if code != 1 {
		t.Fatalf("expected exit 1 for an empty trust root, got %d: %s", code, out.String())
	}
	summary := decodeVerifyOutput(t, &out)
	if want := "PACK_KEY_UNKNOWN"; !bytes.Contains([]byte(summary.Error), []byte(want)) {
		t.Fatalf("expected a %s rejection, got %q", want, summary.Error)
	}
}

func TestVerifyRejectsAMissingSignature(t *testing.T) {
	dir := t.TempDir()
	unsigned := filepath.Join(dir, "company-secrets.json")
	if err := os.WriteFile(unsigned, mustReadFile(t, starterPackPath), 0o600); err != nil {
		t.Fatalf("cannot stage the pack: %v", err)
	}

	var out bytes.Buffer
	code := runVerify([]string{"-keys", starterTrustRoot, unsigned}, &out)

	if code != 1 {
		t.Fatalf("expected exit 1 without a signature, got %d: %s", code, out.String())
	}
	summary := decodeVerifyOutput(t, &out)
	if want := "PACK_SIGNATURE_MISSING"; !bytes.Contains([]byte(summary.Error), []byte(want)) {
		t.Fatalf("expected a %s rejection, got %q", want, summary.Error)
	}
}

func TestVerifyUsageErrors(t *testing.T) {
	var out bytes.Buffer
	if code := runVerify(nil, &out); code != 2 {
		t.Fatalf("expected exit 2 without arguments, got %d", code)
	}
	var outTwo bytes.Buffer
	if code := runVerify([]string{"-keys", starterTrustRoot, "a.json", "b.json"}, &outTwo); code != 2 {
		t.Fatalf("expected exit 2 for two pack arguments, got %d", code)
	}
}

func mustReadFile(t *testing.T, path string) []byte {
	t.Helper()
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("cannot read %s: %v", path, err)
	}
	return raw
}
