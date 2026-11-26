package rules

import (
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"strings"
	"testing"
)

func TestKeyIDIsStableAndShort(t *testing.T) {
	publicKey, _, _ := ed25519.GenerateKey(rand.Reader)
	first := KeyID(publicKey)
	second := KeyID(publicKey)
	if first != second {
		t.Fatalf("KeyID is not stable: %s vs %s", first, second)
	}
	if len(first) != 32 {
		t.Fatalf("KeyID length=%d, want 32", len(first))
	}
	other, _, _ := ed25519.GenerateKey(rand.Reader)
	if KeyID(other) == first {
		t.Fatal("different keys produced the same key ID")
	}
}

func TestFormatAndParseSignature(t *testing.T) {
	_, privateKey, _ := ed25519.GenerateKey(rand.Reader)
	publicKey := privateKey.Public().(ed25519.PublicKey)
	signature := ed25519.Sign(privateKey, []byte("bundle"))

	encoded := FormatSignature(KeyID(publicKey), signature)
	keyID, decoded, err := ParseSignature([]byte(encoded))
	if err != nil {
		t.Fatalf("ParseSignature: %v", err)
	}
	if keyID != KeyID(publicKey) {
		t.Fatalf("keyID=%s, want %s", keyID, KeyID(publicKey))
	}
	if string(decoded) != string(signature) {
		t.Fatal("signature bytes differ")
	}
}

func TestParseLegacySignature(t *testing.T) {
	_, privateKey, _ := ed25519.GenerateKey(rand.Reader)
	signature := ed25519.Sign(privateKey, []byte("bundle"))
	raw := base64.StdEncoding.EncodeToString(signature) + "\n"

	keyID, decoded, err := ParseSignature([]byte(raw))
	if err != nil {
		t.Fatalf("ParseSignature: %v", err)
	}
	if keyID != "" {
		t.Fatalf("keyID=%q, want empty for legacy", keyID)
	}
	if string(decoded) != string(signature) {
		t.Fatal("signature bytes differ")
	}
}

func TestParseSignatureRejectsMalformedHeaders(t *testing.T) {
	_, privateKey, _ := ed25519.GenerateKey(rand.Reader)
	signature := ed25519.Sign(privateKey, []byte("bundle"))
	encoded := base64.StdEncoding.EncodeToString(signature)

	cases := map[string]string{
		"missing fields":  SignatureHeader,
		"bad key id":      SignatureHeader + " not-hex " + encoded,
		"short key id":    SignatureHeader + " abcdef " + encoded,
		"bad base64":      SignatureHeader + " 00112233445566778899aabbccddeeff not-base64",
		"wrong separator": SignatureHeader + " 00112233445566778899aabbccddeeff",
	}
	for name, value := range cases {
		if _, _, err := ParseSignature([]byte(value)); err == nil {
			t.Fatalf("%s: expected an error", name)
		}
	}
}

func TestParseSignatureRejectsEmptyAndShortSignatures(t *testing.T) {
	for name, value := range map[string]string{
		"empty":       "",
		"whitespace":  "  \n",
		"short bytes": base64.StdEncoding.EncodeToString([]byte("short")),
	} {
		if _, _, err := ParseSignature([]byte(value)); err == nil {
			t.Fatalf("%s: expected an error", name)
		}
	}
	if _, _, err := ParseSignature([]byte(SignatureHeader + " 00112233445566778899aabbccddeeff short")); err == nil ||
		!strings.Contains(err.Error(), "base64") {
		t.Fatalf("err=%v, want base64 error", err)
	}
}
