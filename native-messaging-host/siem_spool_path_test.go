package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// The spool must not sit under the install directory: that path grants
// Users:RX, so every local user could read the audit metadata (ADR 0021
// §6/E6, T45). It belongs in the per-user, non-roaming cache directory.
func TestSiemSpoolPathIsPerUserCache(t *testing.T) {
	old := siemSpoolPathOverride
	siemSpoolPathOverride = ""
	t.Cleanup(func() { siemSpoolPathOverride = old })

	path, err := resolveSiemSpoolPath()
	if err != nil {
		t.Fatalf("resolveSiemSpoolPath: %v", err)
	}
	cache, err := os.UserCacheDir()
	if err != nil {
		t.Fatalf("UserCacheDir: %v", err)
	}
	wantDir := filepath.Join(cache, "PrivacyGuardrail", "siem")
	if filepath.Dir(path) != wantDir {
		t.Fatalf("spool dir = %q, want %q", filepath.Dir(path), wantDir)
	}
	if filepath.Base(path) != "spool.jsonl" {
		t.Fatalf("spool file = %q, want spool.jsonl", filepath.Base(path))
	}
	if strings.Contains(strings.ToLower(path), "programdata") {
		t.Fatalf("spool path %q is under the shared install directory", path)
	}
}

func TestSiemSpoolPathOverrideWins(t *testing.T) {
	old := siemSpoolPathOverride
	siemSpoolPathOverride = filepath.Join(t.TempDir(), "spool.jsonl")
	t.Cleanup(func() { siemSpoolPathOverride = old })

	path, err := resolveSiemSpoolPath()
	if err != nil {
		t.Fatalf("resolveSiemSpoolPath: %v", err)
	}
	if path != siemSpoolPathOverride {
		t.Fatalf("path = %q, want the test override %q", path, siemSpoolPathOverride)
	}
}
