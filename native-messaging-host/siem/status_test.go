package siem

import (
	"bytes"
	"crypto/x509"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// statusConfig is a fully configured mTLS host config with a known secret, so
// the leak assertions have something to look for.
func statusConfig(t *testing.T, certLifetime time.Duration) Config {
	t.Helper()
	pki := newTestPKI(t)
	issued := pki.issue(t, "privacy-guardrail-client",
		time.Now().Add(-time.Hour), time.Now().Add(certLifetime),
		x509.ExtKeyUsageClientAuth, nil)
	certFile, keyFile := writeClientFiles(t, issued)
	return Config{
		Enabled:   true,
		AuthMode:  AuthModeMTLS,
		Endpoint:  "https://siem.example:8443/ingest?tenant=secret-tenant",
		AuthToken: "bearer-secret-token",
		CertFile:  certFile,
		KeyFile:   keyFile,
		CAFile:    pki.caFile,
	}
}

func TestStatusOfReportsMetadataOnly(t *testing.T) {
	cfg := statusConfig(t, 60*24*time.Hour)

	spool := testSpool(t, 10)
	mustAppend(t, spool, `{"id":1}`, `{"id":2}`)

	next := time.Now().Add(3 * time.Minute).Truncate(time.Second)
	state, err := json.Marshal(retryState{Next: next, Attempts: 2, Kind: string(ErrHTTP5xx)})
	if err != nil {
		t.Fatalf("marshal retry state: %v", err)
	}
	if err := os.WriteFile(retryStatePath(spool.Path()), state, 0o600); err != nil {
		t.Fatalf("write retry state: %v", err)
	}

	status := StatusOf(cfg, spool, time.Now())

	if !status.Enabled || status.AuthMode != AuthModeMTLS {
		t.Fatalf("status = %+v, want enabled mtls", status)
	}
	if status.EndpointHost != "siem.example:8443" {
		t.Fatalf("endpointHost = %q, want host and port only", status.EndpointHost)
	}
	if !status.CertPresent || status.CertSubject == "" || status.CertNotAfter == nil {
		t.Fatalf("status = %+v, want certificate metadata", status)
	}
	if status.CertDaysLeft < 58 || status.CertDaysLeft > 60 {
		t.Fatalf("certDaysLeft = %d, want ~59", status.CertDaysLeft)
	}
	if status.RotationWarning {
		t.Fatal("a certificate valid for 60 days must not warn")
	}
	if status.LastErrorKind != string(ErrHTTP5xx) {
		t.Fatalf("lastErrorKind = %q, want http_5xx", status.LastErrorKind)
	}
	if status.SpoolEntries != 2 {
		t.Fatalf("spoolEntries = %d, want 2", status.SpoolEntries)
	}
	if status.NextRetry == nil || !status.NextRetry.Equal(next) {
		t.Fatalf("nextRetry = %v, want %v", status.NextRetry, next)
	}
}

func TestStatusOfCarriesNoSecrets(t *testing.T) {
	cfg := statusConfig(t, 60*24*time.Hour)
	status := StatusOf(cfg, testSpool(t, 10), time.Now())

	raw, err := json.Marshal(status)
	if err != nil {
		t.Fatalf("marshal status: %v", err)
	}
	// The token, every path, the query string and any key material must stay
	// host-side (ADR 0021 §8, T49/T41).
	for _, secret := range []string{
		cfg.AuthToken,
		cfg.Endpoint,
		cfg.CertFile,
		cfg.KeyFile,
		cfg.CAFile,
		"secret-tenant",
		"PRIVATE KEY",
		"BEGIN CERTIFICATE",
	} {
		if bytes.Contains(raw, []byte(secret)) {
			t.Fatalf("status leaks %q: %s", secret, raw)
		}
	}
}

func TestStatusOfWarnsWithinThirtyDays(t *testing.T) {
	for _, days := range []int{29, 10, 1} {
		cfg := statusConfig(t, time.Duration(days)*24*time.Hour)
		status := StatusOf(cfg, testSpool(t, 10), time.Now())
		if !status.RotationWarning {
			t.Fatalf("a certificate valid for %d days must warn (ADR 0021 §7)", days)
		}
	}
}

func TestStatusOfWithoutCertificate(t *testing.T) {
	cfg := DefaultConfig()
	cfg.Enabled = true
	cfg.Endpoint = "https://siem.example/ingest"
	cfg.AuthToken = "bearer-secret-token"

	status := StatusOf(cfg, testSpool(t, 10), time.Now())
	if status.CertPresent || status.RotationWarning || status.CertNotAfter != nil {
		t.Fatalf("status = %+v, want no certificate metadata", status)
	}
	if status.EndpointHost != "siem.example" {
		t.Fatalf("endpointHost = %q, want siem.example", status.EndpointHost)
	}
}

func TestValidateConfigAcceptsUsableMTLS(t *testing.T) {
	validation := ValidateConfig(statusConfig(t, 90*24*time.Hour))
	if !validation.Valid || len(validation.Errors) != 0 {
		t.Fatalf("validation = %+v, want valid", validation)
	}
}

func TestValidateConfigWarnsOnRotation(t *testing.T) {
	validation := ValidateConfig(statusConfig(t, 20*24*time.Hour))
	if !validation.Valid {
		t.Fatalf("an expiring certificate is still usable, got %+v", validation)
	}
	if len(validation.Warnings) != 1 || validation.Warnings[0] != string(ErrCertExpiring) {
		t.Fatalf("warnings = %v, want cert_expiring", validation.Warnings)
	}
}

func TestValidateConfigReportsErrorClasses(t *testing.T) {
	expired := statusConfig(t, -2*time.Hour)
	expiring := statusConfig(t, 10*24*time.Hour)
	badCA := filepath.Join(t.TempDir(), "ca.pem")
	if err := os.WriteFile(badCA, []byte("not a pem"), 0o600); err != nil {
		t.Fatalf("write CA: %v", err)
	}

	cases := []struct {
		name string
		cfg  Config
		want string
	}{
		{name: "no endpoint", cfg: Config{Enabled: true, AuthToken: "t"}, want: string(ErrConfigInvalid)},
		{name: "unknown auth mode", cfg: Config{Enabled: true, Endpoint: "https://x.example/i", AuthMode: "digest"}, want: string(ErrConfigInvalid)},
		{name: "mtls without files", cfg: Config{Enabled: true, Endpoint: "https://x.example/i", AuthMode: AuthModeMTLS}, want: string(ErrCertMissing)},
		{name: "expired certificate", cfg: expired, want: string(ErrCertExpired)},
		{name: "broken CA bundle", cfg: Config{Enabled: true, Endpoint: "https://x.example/i", AuthToken: "t", CAFile: badCA}, want: string(ErrCAUnknown)},
		{name: "missing certificate file", cfg: Config{Enabled: true, Endpoint: "https://x.example/i", AuthMode: AuthModeMTLS, CertFile: filepath.Join(t.TempDir(), "gone.crt"), KeyFile: expiring.KeyFile}, want: string(ErrCertMissing)},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			validation := ValidateConfig(tc.cfg)
			if validation.Valid {
				t.Fatalf("validation = %+v, want invalid", validation)
			}
			if len(validation.Errors) == 0 || validation.Errors[0] != tc.want {
				t.Fatalf("errors = %v, want %s", validation.Errors, tc.want)
			}
			raw, err := json.Marshal(validation)
			if err != nil {
				t.Fatalf("marshal validation: %v", err)
			}
			for _, secret := range []string{tc.cfg.AuthToken, tc.cfg.CertFile, tc.cfg.KeyFile, tc.cfg.CAFile, "PRIVATE KEY"} {
				if secret != "" && bytes.Contains(raw, []byte(secret)) {
					t.Fatalf("validation leaks %q: %s", secret, raw)
				}
			}
		})
	}
}

func TestOpenSpoolReadOnlyDoesNotCreateFiles(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "not-created")
	path := filepath.Join(dir, "spool.jsonl")
	spool, err := OpenSpoolReadOnly(path, 10)
	if err != nil {
		t.Fatalf("OpenSpoolReadOnly: %v", err)
	}
	if status := StatusOf(DefaultConfig(), spool, time.Now()); status.SpoolEntries != 0 {
		t.Fatalf("spoolEntries = %d, want 0", status.SpoolEntries)
	}
	if _, err := os.Stat(dir); !os.IsNotExist(err) {
		t.Fatalf("status must not create the spool directory, stat err = %v", err)
	}
}
