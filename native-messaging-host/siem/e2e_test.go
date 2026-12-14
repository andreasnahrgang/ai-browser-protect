package siem

import (
	"context"
	"crypto/x509"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// End-to-end matrix for ADR 0021 (S3 Schritte 2.8): host-local config file ->
// StatusOf -> ValidateConfig -> real mTLS sender -> Forwarder -> drained spool.
type e2eEnv struct {
	cfg     Config
	spool   *Spool
	server  string
	gotCN   string
	gotBody string
}

// newE2EEnv lays out a host-local deployment: pki/ next to siem-host.json,
// relative paths in the config (resolved by LoadHostConfig) and a TLS listener
// that requires a client certificate from the same CA.
func newE2EEnv(t *testing.T, certLifetime time.Duration) *e2eEnv {
	t.Helper()
	pki := newTestPKI(t)
	issued := pki.issue(t, "pg-host", time.Now().Add(-time.Hour), time.Now().Add(certLifetime),
		x509.ExtKeyUsageClientAuth, nil)
	dir := t.TempDir()
	pkiDir := filepath.Join(dir, "pki")
	if err := os.MkdirAll(pkiDir, 0o700); err != nil {
		t.Fatalf("mkdir pki: %v", err)
	}
	writeE2EFile(t, filepath.Join(pkiDir, "client.crt"), issued.certPEM)
	writeE2EFile(t, filepath.Join(pkiDir, "client.key"), issued.keyPEM)
	writeE2EFile(t, filepath.Join(pkiDir, "ca.pem"), pki.caPEM)

	env := &e2eEnv{}
	env.server = startTLSServer(t, pki, true, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		env.gotBody = string(body)
		if r.TLS != nil && len(r.TLS.PeerCertificates) > 0 {
			env.gotCN = r.TLS.PeerCertificates[0].Subject.CommonName
		}
		w.WriteHeader(http.StatusNoContent)
	})).URL

	host := HostConfig{
		Endpoint:  env.server + "/ingest?tenant=secret-tenant",
		AuthToken: "host-bearer-secret",
		CertFile:  "pki/client.crt",
		KeyFile:   "pki/client.key",
		CAFile:    "pki/ca.pem",
	}
	raw, err := json.Marshal(host)
	if err != nil {
		t.Fatalf("marshal host config: %v", err)
	}
	hostPath := filepath.Join(dir, "siem-host.json")
	writeE2EFile(t, hostPath, raw)

	loaded, err := LoadHostConfig(hostPath)
	if err != nil {
		t.Fatalf("LoadHostConfig: %v", err)
	}
	cfg := DefaultConfig()
	cfg.Enabled = true
	cfg.AuthMode = AuthModeMTLS
	cfg.Endpoint = loaded.Endpoint
	cfg.AuthToken = loaded.AuthToken
	cfg.CertFile = loaded.CertFile
	cfg.KeyFile = loaded.KeyFile
	cfg.CAFile = loaded.CAFile
	env.cfg = cfg

	spool, err := OpenSpool(filepath.Join(dir, "spool.jsonl"), 100)
	if err != nil {
		t.Fatalf("OpenSpool: %v", err)
	}
	env.spool = spool
	return env
}

func writeE2EFile(t *testing.T, path string, data []byte) {
	t.Helper()
	if err := os.WriteFile(path, data, 0o600); err != nil {
		t.Fatalf("write %s: %v", path, err)
	}
}

func TestEndToEndMTLSFromHostConfigToDrainedSpool(t *testing.T) {
	env := newE2EEnv(t, 90*24*time.Hour)

	status := StatusOf(env.cfg, env.spool, time.Now())
	if !status.Enabled || status.AuthMode != AuthModeMTLS {
		t.Fatalf("status = %+v, want enabled mtls", status)
	}
	if status.EndpointHost != strings.TrimPrefix(env.server, "https://") {
		t.Fatalf("endpointHost = %q, want host and port only", status.EndpointHost)
	}
	if !status.CertPresent || status.CertSubject == "" || status.CertNotAfter == nil {
		t.Fatalf("status = %+v, want certificate metadata", status)
	}
	if status.RotationWarning {
		t.Fatal("a certificate valid for 90 days must not warn")
	}

	// Status and validation are what the extension sees: no secrets, no paths.
	statusJSON, err := json.Marshal(status)
	if err != nil {
		t.Fatalf("marshal status: %v", err)
	}
	for _, secret := range []string{
		env.cfg.AuthToken, env.cfg.CertFile, env.cfg.KeyFile, env.cfg.CAFile,
		"/ingest", "secret-tenant", "PRIVATE KEY", "BEGIN CERTIFICATE",
	} {
		if strings.Contains(string(statusJSON), secret) {
			t.Fatalf("status leaks %q: %s", secret, statusJSON)
		}
	}

	validation := ValidateConfig(env.cfg)
	validationJSON, err := json.Marshal(validation)
	if err != nil {
		t.Fatalf("marshal validation: %v", err)
	}
	if !validation.Valid || len(validation.Errors) != 0 {
		t.Fatalf("validation = %+v, want valid", validation)
	}
	for _, secret := range []string{env.cfg.AuthToken, env.cfg.CertFile, env.cfg.KeyFile, env.cfg.CAFile, "PRIVATE KEY"} {
		if strings.Contains(string(validationJSON), secret) {
			t.Fatalf("validation leaks %q: %s", secret, validationJSON)
		}
	}

	if err := env.spool.Append([]byte(`{"id":1}`)); err != nil {
		t.Fatalf("Append: %v", err)
	}
	send, err := NewSender(env.cfg)
	if err != nil {
		t.Fatalf("NewSender: %v", err)
	}
	forwarder, err := NewForwarder(env.cfg, env.spool, send, nil)
	if err != nil {
		t.Fatalf("NewForwarder: %v", err)
	}
	n, err := forwarder.TryForward(context.Background())
	if err != nil || n != 1 {
		t.Fatalf("TryForward = (%d, %v), want (1, nil)", n, err)
	}
	if env.gotCN != "pg-host" {
		t.Fatalf("server saw client CN %q, want pg-host", env.gotCN)
	}
	if env.gotBody != `{"id":1}` {
		t.Fatalf("body = %q", env.gotBody)
	}
	if left, err := env.spool.Len(); err != nil || left != 0 {
		t.Fatalf("spool = (%d, %v), want empty after a confirmed send", left, err)
	}
}

func TestEndToEndRotationWarningStillForwards(t *testing.T) {
	env := newE2EEnv(t, 20*24*time.Hour)

	status := StatusOf(env.cfg, env.spool, time.Now())
	if !status.RotationWarning {
		t.Fatalf("status = %+v, want rotation warning within 30 days", status)
	}
	if status.CertDaysLeft < 18 || status.CertDaysLeft > 20 {
		t.Fatalf("certDaysLeft = %d, want ~19", status.CertDaysLeft)
	}
	validation := ValidateConfig(env.cfg)
	if !validation.Valid {
		t.Fatalf("an expiring certificate is still usable, got %+v", validation)
	}
	if len(validation.Warnings) != 1 || validation.Warnings[0] != string(ErrCertExpiring) {
		t.Fatalf("warnings = %v, want cert_expiring", validation.Warnings)
	}

	if err := env.spool.Append([]byte(`{"id":1}`)); err != nil {
		t.Fatalf("Append: %v", err)
	}
	send, err := NewSender(env.cfg)
	if err != nil {
		t.Fatalf("NewSender: %v", err)
	}
	forwarder, err := NewForwarder(env.cfg, env.spool, send, nil)
	if err != nil {
		t.Fatalf("NewForwarder: %v", err)
	}
	if n, err := forwarder.TryForward(context.Background()); err != nil || n != 1 {
		t.Fatalf("TryForward = (%d, %v), want (1, nil)", n, err)
	}
	if left, _ := env.spool.Len(); left != 0 {
		t.Fatalf("spool not drained after the forward, %d left", left)
	}
}

// TestHostLocalConfigErrorMatrix covers the ADR 0021 failure classes that an
// operator hits before a single byte is sent: expired cert, missing file,
// unknown authMode and a missing host config.
func TestHostLocalConfigErrorMatrix(t *testing.T) {
	now := time.Now()
	pki := newTestPKI(t)
	usable := pki.issue(t, "pg-host", now.Add(-time.Hour), now.Add(90*24*time.Hour),
		x509.ExtKeyUsageClientAuth, nil)
	usableCert, usableKey := writeClientFiles(t, usable)
	expired := pki.issue(t, "pg-host", now.Add(-3*time.Hour), now.Add(-2*time.Hour),
		x509.ExtKeyUsageClientAuth, nil)
	expiredCert, expiredKey := writeClientFiles(t, expired)

	base := func() Config {
		cfg := DefaultConfig()
		cfg.Enabled = true
		cfg.Endpoint = "https://siem.example/ingest?tenant=secret-tenant"
		cfg.AuthToken = "host-bearer-secret"
		cfg.AuthMode = AuthModeMTLS
		cfg.CertFile, cfg.KeyFile, cfg.CAFile = usableCert, usableKey, pki.caFile
		return cfg
	}

	cases := []struct {
		name string
		cfg  Config
		want string
	}{
		{
			name: "expired certificate",
			cfg:  func() Config { c := base(); c.CertFile, c.KeyFile = expiredCert, expiredKey; return c }(),
			want: string(ErrCertExpired),
		},
		{
			name: "missing certificate file",
			cfg:  func() Config { c := base(); c.CertFile = filepath.Join(t.TempDir(), "gone.crt"); return c }(),
			want: string(ErrCertMissing),
		},
		{
			name: "missing key file",
			cfg:  func() Config { c := base(); c.KeyFile = filepath.Join(t.TempDir(), "gone.key"); return c }(),
			want: string(ErrCertMissing),
		},
		{
			name: "unknown authMode",
			cfg:  func() Config { c := base(); c.AuthMode = "digest"; return c }(),
			want: string(ErrConfigInvalid),
		},
		{
			name: "missing host config",
			cfg: func() Config {
				c := DefaultConfig()
				c.Enabled = true
				c.AuthMode = AuthModeMTLS
				return c
			}(),
			want: string(ErrConfigInvalid),
		},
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
			for _, secret := range []string{tc.cfg.AuthToken, tc.cfg.CertFile, tc.cfg.KeyFile, tc.cfg.CAFile, "secret-tenant", "PRIVATE KEY"} {
				if secret != "" && strings.Contains(string(raw), secret) {
					t.Fatalf("validation leaks %q: %s", secret, raw)
				}
			}

			statusJSON, err := json.Marshal(StatusOf(tc.cfg, testSpool(t, 10), now))
			if err != nil {
				t.Fatalf("marshal status: %v", err)
			}
			for _, secret := range []string{tc.cfg.AuthToken, tc.cfg.CertFile, tc.cfg.KeyFile, tc.cfg.CAFile, "secret-tenant"} {
				if secret != "" && strings.Contains(string(statusJSON), secret) {
					t.Fatalf("status leaks %q: %s", secret, statusJSON)
				}
			}
		})
	}

	t.Run("expired certificate sends nothing and keeps spool", func(t *testing.T) {
		cfg := base()
		cfg.CertFile, cfg.KeyFile = expiredCert, expiredKey
		spool := testSpool(t, 10)
		mustAppend(t, spool, `{"id":1}`)

		_, err := NewSender(cfg)
		if ErrorKindOf(err) != ErrCertExpired {
			t.Fatalf("NewSender = %v, want cert_expired", err)
		}
		if left, _ := spool.Len(); left != 1 {
			t.Fatalf("event must stay spooled, %d left", left)
		}
		status := StatusOf(cfg, spool, now)
		if !status.CertPresent || !status.RotationWarning || status.CertNotAfter == nil || !status.CertNotAfter.Before(now) {
			t.Fatalf("status = %+v, want an expired certificate flagged for rotation", status)
		}
	})

	t.Run("missing host config file", func(t *testing.T) {
		path := filepath.Join(t.TempDir(), "siem-host.json")
		host, err := LoadHostConfig(path)
		if err != nil || host != (HostConfig{}) {
			t.Fatalf("LoadHostConfig(missing) = (%+v, %v), want zero value and nil", host, err)
		}
		status := StatusOf(DefaultConfig(), testSpool(t, 10), now)
		if status.EndpointHost != "" || status.CertPresent || status.SpoolEntries != 0 {
			t.Fatalf("status = %+v, want an empty disabled status", status)
		}
	})

	t.Run("unknown authMode is refused by the sender", func(t *testing.T) {
		cfg := base()
		cfg.AuthMode = "digest"
		if _, err := NewSender(cfg); ErrorKindOf(err) != ErrConfigInvalid {
			t.Fatalf("NewSender = %v, want config_invalid", err)
		}
	})
}
