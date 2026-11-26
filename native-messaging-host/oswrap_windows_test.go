//go:build windows

package main

import (
	"bytes"
	"testing"
)

func TestDPAPIRoundTrip(t *testing.T) {
	key := testDataKey()
	wrapped, err := dpapiProtect(testKeyID, key)
	if err != nil {
		t.Fatalf("protect: %v", err)
	}
	if len(wrapped) == 0 {
		t.Fatal("DPAPI returned an empty blob")
	}

	got, err := dpapiUnprotect(testKeyID, wrapped)
	if err != nil {
		t.Fatalf("unprotect: %v", err)
	}
	if !bytes.Equal(got, key) {
		t.Fatal("round-trip mismatch")
	}

	if _, err := dpapiUnprotect("fedcba9876543210fedcba9876543210", wrapped); err == nil {
		t.Fatal("expected a different keyID to fail the entropy check")
	}
}
