// Package siem implements the optional, policy-gated SIEM forwarding of
// metadata-only audit events (ADR 0007 stage 2a, ADR 0021 stage 2b).
//
// The forwarder lives in the native messaging host, not in the extension:
// the extension stays free of network egress for audit data, and the host is
// already the policy-controlled enterprise component. Forwarding is opt-in
// (default off), batches events, retries with capped exponential backoff,
// and spools locally while the endpoint is unavailable. The kill-switch gate
// is evaluated before every send; local auditing is never affected.
//
// Client certificate, private key and CA stay host-local (ADR 0021 §2): the
// extension selects only the auth mode, never key material or paths.
package siem

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/url"
	"os"
	"path/filepath"
	"time"
)

// Config is the policy-controlled forwarding configuration. No prompt,
// response, or original PII value ever reaches this package.
type Config struct {
	Enabled   bool   // opt-in; default false
	Endpoint  string // authenticated webhook URL; absolute https only
	AuthToken string // bearer secret; required in bearer mode — an empty token never results in an unauthenticated send
	AuthMode  string // "bearer" (default) or "mtls"; the extension picks only the mode

	CertFile string // host-local client certificate (PEM); never sent by the extension
	KeyFile  string // host-local private key (PEM); never sent by the extension
	CAFile   string // host-local CA bundle; when set it pins the server CA

	Timeout         time.Duration // per attempt; default DefaultTimeout
	BatchSize       int           // events per request
	MaxSpoolEntries int           // hard spool cap; oldest entries drop first
}

const (
	AuthModeBearer = "bearer"
	AuthModeMTLS   = "mtls"

	DefaultBatchSize       = 100
	DefaultMaxSpoolEntries = 10000
	DefaultTimeout         = 15 * time.Second
	minBatchSize           = 1
	minSpoolEntries        = 10
)

// DefaultConfig returns the safe defaults: forwarding off, bounded batches,
// a bounded spool.
func DefaultConfig() Config {
	return Config{
		Enabled:         false,
		BatchSize:       DefaultBatchSize,
		MaxSpoolEntries: DefaultMaxSpoolEntries,
		Timeout:         DefaultTimeout,
	}
}

// normalized clamps unset or invalid fields to the defaults.
func (c Config) normalized() Config {
	if c.AuthMode == "" {
		c.AuthMode = AuthModeBearer
	}
	if c.Timeout <= 0 {
		c.Timeout = DefaultTimeout
	}
	if c.BatchSize < minBatchSize {
		c.BatchSize = DefaultBatchSize
	}
	if c.MaxSpoolEntries < minSpoolEntries {
		c.MaxSpoolEntries = DefaultMaxSpoolEntries
	}
	return c
}

// validate rejects every combination that would send without authentication
// or to a non-TLS target. It never downgrades: an mTLS config without usable
// certificate material is an error, not a bearer fallback.
func (c Config) validate() error {
	u, err := url.Parse(c.Endpoint)
	if err != nil || !u.IsAbs() || u.Host == "" || u.Scheme != "https" {
		return configInvalid("endpoint must be an absolute https URL")
	}
	switch c.AuthMode {
	case AuthModeBearer:
		if c.AuthToken == "" {
			return configInvalid("bearer auth selected but no authToken configured")
		}
	case AuthModeMTLS:
		if c.CertFile == "" || c.KeyFile == "" {
			return certMissing("mtls auth selected but certFile/keyFile are not configured")
		}
	default:
		return configInvalid("unknown authMode %q", c.AuthMode)
	}
	return nil
}

// HostConfig is the host-local forwarding configuration (ADR 0021 §2, E4):
// endpoint, auth token and certificate material all come from here, never from
// the extension. The file lives in the protected install directory.
type HostConfig struct {
	Endpoint  string `json:"endpoint"`
	AuthToken string `json:"authToken"`
	CertFile  string `json:"certFile"`
	KeyFile   string `json:"keyFile"`
	CAFile    string `json:"caFile"`
}

// LoadHostConfig reads the host-local config file. A missing file means only
// "not configured" (the caller must then refuse to forward); unreadable,
// malformed or unknown fields are an explicit error, never a silent bearer
// fallback. Relative paths are resolved against the file's directory.
func LoadHostConfig(path string) (HostConfig, error) {
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return HostConfig{}, nil
	}
	if err != nil {
		return HostConfig{}, err
	}
	var t HostConfig
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&t); err != nil {
		return HostConfig{}, err
	}
	dir := filepath.Dir(path)
	for _, p := range []*string{&t.CertFile, &t.KeyFile, &t.CAFile} {
		if *p != "" && !filepath.IsAbs(*p) {
			*p = filepath.Join(dir, *p)
		}
	}
	return t, nil
}
