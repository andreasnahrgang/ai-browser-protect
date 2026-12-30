package main

import (
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	policy "privacyguardrail/native-messaging-host/policy"
	rules "privacyguardrail/native-messaging-host/rules"
)

func withPolicyPath(t *testing.T, path string) {
	t.Helper()
	previous := policyPathOverride
	policyPathOverride = path
	t.Cleanup(func() { policyPathOverride = previous })
}

func withPolicyKeys(t *testing.T, publicKeys ...ed25519.PublicKey) {
	t.Helper()
	previousSingle := policyPublicKeyBase64
	previousRing := policyPublicKeysBase64
	encoded := make([]string, 0, len(publicKeys))
	for _, publicKey := range publicKeys {
		encoded = append(encoded, base64.StdEncoding.EncodeToString(publicKey))
	}
	policyPublicKeyBase64 = ""
	policyPublicKeysBase64 = strings.Join(encoded, ",")
	t.Cleanup(func() {
		policyPublicKeyBase64 = previousSingle
		policyPublicKeysBase64 = previousRing
	})
}

func writePolicyBundle(t *testing.T, path string, counter int64) {
	t.Helper()
	now := time.Now().UnixMilli()
	data, err := json.Marshal(policy.Bundle{
		SchemaVersion:   policy.SchemaVersion,
		PolicyVersion:   3,
		IssuedAt:        now,
		ExpiresAt:       now + 24*60*60*1000,
		RollbackCounter: counter,
		Policy:          json.RawMessage(`{"enabled":true,"failClosed":true}`),
	})
	if err != nil {
		t.Fatalf("marshal bundle: %v", err)
	}
	if err := os.WriteFile(path, data, 0o600); err != nil {
		t.Fatalf("write bundle: %v", err)
	}
}

func signPolicyBundle(t *testing.T, path string, privateKey ed25519.PrivateKey) {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read bundle: %v", err)
	}
	publicKey := privateKey.Public().(ed25519.PublicKey)
	signature := ed25519.Sign(privateKey, data)
	encoded := rules.FormatSignature(rules.KeyID(publicKey), signature)
	if err := os.WriteFile(path+".sig", []byte(encoded), 0o600); err != nil {
		t.Fatalf("write signature: %v", err)
	}
}

func TestHandleRequestGetPolicy(t *testing.T) {
	publicKey, privateKey, _ := ed25519.GenerateKey(rand.Reader)
	withPolicyKeys(t, publicKey)
	path := filepath.Join(t.TempDir(), "policy.json")
	withPolicyPath(t, path)
	writePolicyBundle(t, path, 2)
	signPolicyBundle(t, path, privateKey)

	response := handleRequest(Request{Type: "GET_POLICY"}, testLogger())
	if !response.Success {
		t.Fatalf("unexpected failure: %+v", response)
	}
	if response.PolicyVersion != 3 || response.PolicyRollbackCounter != 2 {
		t.Fatalf("unexpected metadata: %+v", response)
	}
	if !response.PolicySignatureValid || !response.PolicySignatureRequired {
		t.Fatalf("signature state: %+v", response)
	}
	if response.PolicyKeyID != rules.KeyID(publicKey) {
		t.Fatalf("keyId=%s", response.PolicyKeyID)
	}
	if !strings.Contains(string(response.Policy), `"failClosed":true`) {
		t.Fatalf("policy=%s", response.Policy)
	}
}

func TestHandleRequestRejectsTamperedPolicy(t *testing.T) {
	publicKey, privateKey, _ := ed25519.GenerateKey(rand.Reader)
	withPolicyKeys(t, publicKey)
	path := filepath.Join(t.TempDir(), "policy.json")
	withPolicyPath(t, path)
	writePolicyBundle(t, path, 1)
	signPolicyBundle(t, path, privateKey)
	if err := os.WriteFile(path, append([]byte(" "), mustRead(t, path)...), 0o600); err != nil {
		t.Fatalf("tamper: %v", err)
	}

	response := handleRequest(Request{Type: "GET_POLICY"}, testLogger())
	if response.Success || !strings.Contains(response.Error, "signature is invalid") {
		t.Fatalf("unexpected response: %+v", response)
	}
}

func TestHandleRequestRejectsExpiredPolicy(t *testing.T) {
	publicKey, _, _ := ed25519.GenerateKey(rand.Reader)
	withPolicyKeys(t, publicKey)
	path := filepath.Join(t.TempDir(), "policy.json")
	withPolicyPath(t, path)
	expired := time.Now().Add(-time.Hour).UnixMilli()
	data, _ := json.Marshal(policy.Bundle{
		SchemaVersion:   policy.SchemaVersion,
		PolicyVersion:   1,
		IssuedAt:        expired - 1000,
		ExpiresAt:       expired,
		RollbackCounter: 1,
		Policy:          json.RawMessage(`{"enabled":true}`),
	})
	if err := os.WriteFile(path, data, 0o600); err != nil {
		t.Fatalf("write bundle: %v", err)
	}

	response := handleRequest(Request{Type: "GET_POLICY"}, testLogger())
	if response.Success || !strings.Contains(response.Error, "expired") {
		t.Fatalf("unexpected response: %+v", response)
	}
}

func TestHandleRequestRejectsPolicyRollback(t *testing.T) {
	publicKey, privateKey, _ := ed25519.GenerateKey(rand.Reader)
	withPolicyKeys(t, publicKey)
	path := filepath.Join(t.TempDir(), "policy.json")
	withPolicyPath(t, path)
	writePolicyBundle(t, path, 2)
	signPolicyBundle(t, path, privateKey)

	last := int64(3)
	response := handleRequest(Request{Type: "GET_POLICY", LastRollbackCounter: &last}, testLogger())
	if response.Success || !strings.Contains(response.Error, "rollback") {
		t.Fatalf("unexpected response: %+v", response)
	}

	equal := int64(2)
	response = handleRequest(Request{Type: "GET_POLICY", LastRollbackCounter: &equal}, testLogger())
	if !response.Success {
		t.Fatalf("equal counter rejected: %+v", response)
	}
}

func TestHandleRequestRejectsUnknownPolicyKey(t *testing.T) {
	trustedKey, _, _ := ed25519.GenerateKey(rand.Reader)
	_, otherPrivate, _ := ed25519.GenerateKey(rand.Reader)
	withPolicyKeys(t, trustedKey)
	path := filepath.Join(t.TempDir(), "policy.json")
	withPolicyPath(t, path)
	writePolicyBundle(t, path, 1)
	signPolicyBundle(t, path, otherPrivate)

	response := handleRequest(Request{Type: "GET_POLICY"}, testLogger())
	if response.Success || !strings.Contains(response.Error, "unknown key id") {
		t.Fatalf("unexpected response: %+v", response)
	}
}

func TestHandleRequestReportsMissingPolicy(t *testing.T) {
	path := filepath.Join(t.TempDir(), "missing.json")
	withPolicyPath(t, path)

	response := handleRequest(Request{Type: "GET_POLICY"}, testLogger())
	if response.Success || response.Error != "no policy bundle available" {
		t.Fatalf("unexpected response: %+v", response)
	}
}

func TestHandleRequestAcceptsUnsignedPolicyInDevelopment(t *testing.T) {
	withPolicyKeys(t)
	path := filepath.Join(t.TempDir(), "policy.json")
	withPolicyPath(t, path)
	writePolicyBundle(t, path, 1)

	response := handleRequest(Request{Type: "GET_POLICY"}, testLogger())
	if !response.Success {
		t.Fatalf("unexpected failure: %+v", response)
	}
	if response.PolicySignatureValid || response.PolicySignatureRequired {
		t.Fatalf("signature state: %+v", response)
	}
}

func TestHandleRequestRejectsUnsignedPolicyWhenProductionRequiresSignature(t *testing.T) {
	withPolicyKeys(t)
	withRequireSignedBuild(t, true)
	path := filepath.Join(t.TempDir(), "policy.json")
	withPolicyPath(t, path)
	writePolicyBundle(t, path, 1)

	response := handleRequest(Request{Type: "GET_POLICY"}, testLogger())
	if response.Success || !strings.Contains(response.Error, "policy public key is required in signed builds") {
		t.Fatalf("unexpected response: %+v", response)
	}
}

func TestHandleRequestAcceptsSignedPolicyWhenProductionRequiresSignature(t *testing.T) {
	publicKey, privateKey, _ := ed25519.GenerateKey(rand.Reader)
	withPolicyKeys(t, publicKey)
	withRequireSignedBuild(t, true)
	path := filepath.Join(t.TempDir(), "policy.json")
	withPolicyPath(t, path)
	writePolicyBundle(t, path, 1)
	signPolicyBundle(t, path, privateKey)

	response := handleRequest(Request{Type: "GET_POLICY"}, testLogger())
	if !response.Success {
		t.Fatalf("unexpected failure: %+v", response)
	}
	if !response.PolicySignatureValid || !response.PolicySignatureRequired {
		t.Fatalf("signature state: %+v", response)
	}
}

func mustRead(t *testing.T, path string) []byte {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read: %v", err)
	}
	return data
}
