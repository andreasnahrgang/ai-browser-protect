package main

import (
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

// characterizationWithoutActivePack points the pack lookup at an empty
// directory so the handler falls through to the legacy rules file.
func characterizationWithoutActivePack(t *testing.T) {
	t.Helper()
	previous := packDirOverride
	packDirOverride = t.TempDir()
	t.Cleanup(func() { packDirOverride = previous })
}

// characterizationWithoutConfigDir makes os.UserConfigDir fail without any
// product change: HOME (and XDG_CONFIG_HOME) are the only inputs it reads.
func characterizationWithoutConfigDir(t *testing.T) {
	t.Helper()
	// windows: HOME/XDG_CONFIG_HOME do not drive os.UserConfigDir; path-unavailable simulation not portable — see W1.5
	if runtime.GOOS == "windows" {
		t.Skip("windows: path-unavailable simulation not portable — see W1.5")
	}
	t.Setenv("HOME", "")
	t.Setenv("XDG_CONFIG_HOME", "")
}

func TestGetRulesMapsLoadErrorsWithoutPathLeaks(t *testing.T) {
	cases := map[string]struct {
		content string
		write   bool
		want    string
	}{
		"missing rules file": {want: "rules file could not be read"},
		"unsupported schema version": {
			content: `{"schemaVersion": 3, "rules": []}`,
			write:   true,
			// No want: validation diagnoses stay raw and actionable.
		},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			characterizationWithoutActivePack(t)
			path := filepath.Join(t.TempDir(), "company-secrets.json")
			if tc.write {
				if err := os.WriteFile(path, []byte(tc.content), 0o600); err != nil {
					t.Fatalf("write rules: %v", err)
				}
			}
			previous := rulesFileOverride
			rulesFileOverride = path
			t.Cleanup(func() { rulesFileOverride = previous })

			_, loadErr := loadRules(path)
			if loadErr == nil {
				t.Fatal("fixture must fail loadRules")
			}

			response := handleRequest(Request{Type: "GET_RULES"}, testLogger())

			// Regression (fixed 2026-12-19): I/O failures map to a stable
			// message without the absolute path; validation diagnoses stay
			// raw and actionable.
			if response.Success || response.ProtocolVersion != protocolVersion {
				t.Fatalf("response = %+v, want a protocol-versioned failure", response)
			}
			want := tc.want
			if want == "" {
				want = loadErr.Error()
			}
			if response.Error != want {
				t.Fatalf("error = %q, want %q", response.Error, want)
			}
			if strings.Contains(response.Error, path) {
				t.Fatalf("error = %q, must not leak the rules path %q", response.Error, path)
			}
			if response.RulesLoaded || response.RulesCount != 0 || len(response.Rules) != 0 {
				t.Fatalf("failed response carries rules: %+v", response)
			}
		})
	}
}

func TestHealthMirrorsActivePack(t *testing.T) {
	withPack(t, "health-pack", 2)
	previousKey, previousRing := rulesPublicKeyBase64, rulesPublicKeysBase64
	rulesPublicKeyBase64, rulesPublicKeysBase64 = "", ""
	t.Cleanup(func() {
		rulesPublicKeyBase64, rulesPublicKeysBase64 = previousKey, previousRing
	})

	t.Run("legacy rules missing", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "missing.json")
		previous := rulesFileOverride
		rulesFileOverride = path
		t.Cleanup(func() { rulesFileOverride = previous })

		packed := handleRequest(Request{Type: "GET_RULES"}, testLogger())
		if !packed.Success || packed.RulesCount != 2 || packed.PackID != "health-pack" {
			t.Fatalf("GET_RULES = %+v, want the active pack with 2 rules", packed)
		}

		_, loadErr := loadRules(path)
		if loadErr == nil {
			t.Fatal("fixture must fail loadRules")
		}
		health := handleRequest(Request{Type: "HEALTH"}, testLogger())

		// Regression (fixed 2026-12-19): HEALTH consults the active pack first,
		// so a verified pack keeps the host healthy even when the legacy file
		// is broken. The fixture above proves loadRules still fails.
		if !health.Success || !health.RulesLoaded || health.RulesCount != 2 {
			t.Fatalf("HEALTH = %+v, want the active pack with 2 rules", health)
		}
		if health.Error != "" {
			t.Fatalf("HEALTH error = %q, want none", health.Error)
		}
	})

	t.Run("legacy rules present", func(t *testing.T) {
		withRulesFile(t, validRulesJSON)

		packed := handleRequest(Request{Type: "GET_RULES"}, testLogger())
		if !packed.Success || packed.RulesCount != 2 || packed.PackID != "health-pack" {
			t.Fatalf("GET_RULES = %+v, want the active pack with 2 rules", packed)
		}
		health := handleRequest(Request{Type: "HEALTH"}, testLogger())

		// Regression (fixed 2026-12-19): HEALTH reports the active pack (2),
		// not the legacy file (1), so GET_RULES and HEALTH agree.
		if !health.Success || !health.RulesLoaded {
			t.Fatalf("HEALTH = %+v, want success from the active pack", health)
		}
		if health.RulesCount != 2 {
			t.Fatalf("HEALTH rulesCount = %d, want 2 from the active pack", health.RulesCount)
		}
	})
}

func TestCharacterizationReportStatusErrorArms(t *testing.T) {
	t.Run("fleet status path unavailable", func(t *testing.T) {
		previous := fleetStatusPathOverride
		fleetStatusPathOverride = ""
		t.Cleanup(func() { fleetStatusPathOverride = previous })
		characterizationWithoutConfigDir(t)
		if _, err := resolveFleetStatusPath(); err == nil {
			t.Fatal("fixture must fail resolveFleetStatusPath")
		}

		response := handleRequest(Request{
			Type:   "REPORT_STATUS",
			Status: statusPayload(t, nil),
		}, testLogger())

		if response.Success || response.Error != "fleet status path is unavailable" {
			t.Fatalf("response = %+v, want the path failure", response)
		}
		if len(response.Status) != 0 || response.StatusPath != "" {
			t.Fatalf("failed response carries status: %+v", response)
		}
	})

	t.Run("fleet status could not be written", func(t *testing.T) {
		blocker := filepath.Join(t.TempDir(), "blocker")
		if err := os.WriteFile(blocker, []byte("x"), 0o600); err != nil {
			t.Fatalf("write blocker: %v", err)
		}
		withFleetStatusPath(t, filepath.Join(blocker, "status.json"))

		response := handleRequest(Request{
			Type:   "REPORT_STATUS",
			Status: statusPayload(t, nil),
		}, testLogger())

		if response.Success || response.Error != "fleet status could not be written" {
			t.Fatalf("response = %+v, want the write failure", response)
		}
		if len(response.Status) != 0 || response.StatusPath != "" {
			t.Fatalf("failed response carries status: %+v", response)
		}
	})
}

func TestCharacterizationGetStatusPathUnavailable(t *testing.T) {
	previous := fleetStatusPathOverride
	fleetStatusPathOverride = ""
	t.Cleanup(func() { fleetStatusPathOverride = previous })
	characterizationWithoutConfigDir(t)
	if _, err := resolveFleetStatusPath(); err == nil {
		t.Fatal("fixture must fail resolveFleetStatusPath")
	}

	response := handleRequest(Request{Type: "GET_STATUS"}, testLogger())

	if response.Success || response.Error != "fleet status path is unavailable" {
		t.Fatalf("response = %+v, want the path failure", response)
	}
	if len(response.Status) != 0 || response.StatusPath != "" {
		t.Fatalf("failed response carries status: %+v", response)
	}
}

func TestCharacterizationAnchorAuditCheckpointErrorArms(t *testing.T) {
	t.Run("audit anchor path unavailable", func(t *testing.T) {
		previous := auditAnchorPathOverride
		auditAnchorPathOverride = ""
		t.Cleanup(func() { auditAnchorPathOverride = previous })
		t.Setenv("PG_AUDIT_ANCHOR_PATH", "")
		characterizationWithoutConfigDir(t)
		if _, err := resolveAuditAnchorPath(); err == nil {
			t.Fatal("fixture must fail resolveAuditAnchorPath")
		}

		response := handleRequest(anchorRequest(t, 1, strings.Repeat("1", 64)), testLogger())

		if response.Success || response.Error != "audit anchor path is unavailable" {
			t.Fatalf("response = %+v, want the path failure", response)
		}
		if len(response.AuditAnchor) != 0 {
			t.Fatalf("failed response carries an anchor: %+v", response)
		}
	})

	t.Run("audit anchor could not be written", func(t *testing.T) {
		blocker := filepath.Join(t.TempDir(), "blocker")
		if err := os.WriteFile(blocker, []byte("x"), 0o600); err != nil {
			t.Fatalf("write blocker: %v", err)
		}
		previous := auditAnchorPathOverride
		auditAnchorPathOverride = filepath.Join(blocker, "audit-anchor.json")
		t.Cleanup(func() { auditAnchorPathOverride = previous })

		response := handleRequest(anchorRequest(t, 1, strings.Repeat("1", 64)), testLogger())

		if response.Success || response.Error != "audit anchor could not be written" {
			t.Fatalf("response = %+v, want the write failure", response)
		}
		if len(response.AuditAnchor) != 0 {
			t.Fatalf("failed response carries an anchor: %+v", response)
		}
	})
}

func TestCharacterizationGetAuditAnchorErrorArms(t *testing.T) {
	t.Run("audit anchor path unavailable", func(t *testing.T) {
		previous := auditAnchorPathOverride
		auditAnchorPathOverride = ""
		t.Cleanup(func() { auditAnchorPathOverride = previous })
		t.Setenv("PG_AUDIT_ANCHOR_PATH", "")
		characterizationWithoutConfigDir(t)
		if _, err := resolveAuditAnchorPath(); err == nil {
			t.Fatal("fixture must fail resolveAuditAnchorPath")
		}

		response := handleRequest(Request{Type: "GET_AUDIT_ANCHOR"}, testLogger())

		if response.Success || response.Error != "audit anchor path is unavailable" {
			t.Fatalf("response = %+v, want the path failure", response)
		}
	})

	t.Run("read failures classify decode and io errors", func(t *testing.T) {
		cases := map[string]struct {
			prepare func(t *testing.T) string
			want    string
		}{
			"corrupt json": {
				prepare: func(t *testing.T) string {
					path := filepath.Join(t.TempDir(), "audit-anchor.json")
					if err := os.WriteFile(path, []byte("{not json"), 0o600); err != nil {
						t.Fatalf("write anchor: %v", err)
					}
					return path
				},
				want: "stored audit anchor is invalid",
			},
			"path is a directory": {
				prepare: func(t *testing.T) string {
					return t.TempDir()
				},
				// Regression (fixed 2026-12-19): an I/O failure used to be
				// diagnosed as tampering ("stored audit anchor is invalid").
				want: "stored audit anchor could not be read",
			},
		}
		for name, tc := range cases {
			t.Run(name, func(t *testing.T) {
				path := tc.prepare(t)
				previous := auditAnchorPathOverride
				auditAnchorPathOverride = path
				t.Cleanup(func() { auditAnchorPathOverride = previous })

				_, readErr := readAuditAnchor(path)
				if readErr == nil || errors.Is(readErr, os.ErrNotExist) {
					t.Fatalf("fixture must fail readAuditAnchor with a non-ErrNotExist error, got %v", readErr)
				}

				response := handleRequest(Request{Type: "GET_AUDIT_ANCHOR"}, testLogger())

				if response.Success || response.Error != tc.want {
					t.Fatalf("response = %+v, want the %q failure", response, tc.want)
				}
				if len(response.AuditAnchor) != 0 {
					t.Fatalf("failed response carries an anchor: %+v", response)
				}
			})
		}
	})
}
