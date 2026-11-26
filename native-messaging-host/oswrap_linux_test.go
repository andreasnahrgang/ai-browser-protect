//go:build linux

package main

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"testing"
)

func TestLibsecretRoundTrip(t *testing.T) {
	wrapper := linuxKeyWrapper{}
	if !wrapper.Available() {
		t.Skip("secret-tool is unavailable")
	}

	random := make([]byte, 16)
	if _, err := rand.Read(random); err != nil {
		t.Fatalf("random: %v", err)
	}
	keyID := hex.EncodeToString(random)
	key := testDataKey()

	if _, err := wrapper.Wrap(keyID, key); err != nil {
		t.Skipf("libsecret is not usable in this environment: %v", err)
	}
	t.Cleanup(func() { _ = wrapper.Delete(keyID) })

	got, err := wrapper.Unwrap(keyID, nil)
	if err != nil {
		t.Fatalf("unwrap: %v", err)
	}
	if !bytes.Equal(got, key) {
		t.Fatalf("round-trip mismatch")
	}
}
