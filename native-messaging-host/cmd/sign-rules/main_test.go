package main

import (
	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"os"
	"path/filepath"
	"strings"
	"testing"

	rules "privacyguardrail/native-messaging-host/rules"
)

func writeRules(t *testing.T, content string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "company-secrets.json")
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatalf("write rules: %v", err)
	}
	return path
}

func TestRunWritesKeyAwareSignature(t *testing.T) {
	_, privateKey, _ := ed25519.GenerateKey(rand.Reader)
	seed := base64.StdEncoding.EncodeToString(privateKey.Seed())
	path := writeRules(t, `{"schemaVersion":2,"rules":[]}`)

	var stdout, stderr bytes.Buffer
	if err := run([]string{"-in", path, "-key", seed}, &stdout, &stderr); err != nil {
		t.Fatalf("run: %v (stderr=%s)", err, stderr.String())
	}

	raw, err := os.ReadFile(path + ".sig")
	if err != nil {
		t.Fatalf("read signature: %v", err)
	}
	keyID, signature, err := rules.ParseSignature(raw)
	if err != nil {
		t.Fatalf("parse signature: %v", err)
	}
	if keyID != rules.KeyID(privateKey.Public().(ed25519.PublicKey)) {
		t.Fatalf("keyID=%s, want the public-key fingerprint", keyID)
	}
	data, _ := os.ReadFile(path)
	if !ed25519.Verify(privateKey.Public().(ed25519.PublicKey), data, signature) {
		t.Fatal("signature does not verify")
	}
}

func TestRunLegacyFormat(t *testing.T) {
	_, privateKey, _ := ed25519.GenerateKey(rand.Reader)
	seed := base64.StdEncoding.EncodeToString(privateKey.Seed())
	path := writeRules(t, `{"schemaVersion":2,"rules":[]}`)

	var stdout, stderr bytes.Buffer
	if err := run([]string{"-in", path, "-key", seed, "-legacy"}, &stdout, &stderr); err != nil {
		t.Fatalf("run: %v", err)
	}
	raw, _ := os.ReadFile(path + ".sig")
	keyID, _, err := rules.ParseSignature(raw)
	if err != nil {
		t.Fatalf("parse signature: %v", err)
	}
	if keyID != "" {
		t.Fatalf("legacy signature has keyID %q, want empty", keyID)
	}
}

func TestRunPrintsKeyID(t *testing.T) {
	_, privateKey, _ := ed25519.GenerateKey(rand.Reader)
	seed := base64.StdEncoding.EncodeToString(privateKey.Seed())

	var stdout, stderr bytes.Buffer
	if err := run([]string{"-key", seed, "-print-key-id"}, &stdout, &stderr); err != nil {
		t.Fatalf("run: %v", err)
	}
	want := rules.KeyID(privateKey.Public().(ed25519.PublicKey))
	if strings.TrimSpace(stdout.String()) != want {
		t.Fatalf("stdout=%q, want %q", stdout.String(), want)
	}
}

func TestRunRequiresKey(t *testing.T) {
	t.Setenv("PG_RULES_SIGNING_KEY", "")
	var stdout, stderr bytes.Buffer
	err := run([]string{"-print-key-id"}, &stdout, &stderr)
	if err == nil || !strings.Contains(err.Error(), "required") {
		t.Fatalf("err=%v, want missing-key error", err)
	}
}
