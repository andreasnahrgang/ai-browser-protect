package siem

import (
	"crypto/x509"
	"encoding/pem"
	"errors"
	"net/url"
	"os"
	"time"
)

// RotationWarningDays is the ADR 0021 §7 threshold: a client certificate that
// expires sooner is reported in the status and in VALIDATE_SIEM_CONFIG.
const RotationWarningDays = 30

// rotationWindow is the warning threshold as a duration.
const rotationWindow = RotationWarningDays * 24 * time.Hour

// Status is the read-only forwarding state the extension may see (ADR 0021
// §8, E8). It is metadata only: never a token, key, certificate body, endpoint
// path or query (T49).
type Status struct {
	Enabled         bool       `json:"enabled"`
	AuthMode        string     `json:"authMode"`
	EndpointHost    string     `json:"endpointHost,omitempty"`
	CertPresent     bool       `json:"certPresent"`
	CertSubject     string     `json:"certSubject,omitempty"`
	CertNotAfter    *time.Time `json:"certNotAfter,omitempty"`
	CertDaysLeft    int        `json:"certDaysLeft"`
	RotationWarning bool       `json:"rotationWarning"`
	LastErrorKind   string     `json:"lastErrorKind,omitempty"`
	SpoolEntries    int        `json:"spoolEntries"`
	SpoolDropped    uint64     `json:"spoolDropped"`
	NextRetry       *time.Time `json:"nextRetry,omitempty"`
}

// StatusOf builds the status from the merged host-local config, the spool and
// the persisted retry state. It reads files and never writes or sends.
func StatusOf(cfg Config, spool *Spool, now time.Time) Status {
	cfg = cfg.normalized()
	status := Status{Enabled: cfg.Enabled, AuthMode: cfg.AuthMode}

	// Host and port only: path, query, userinfo and the token stay host-side.
	if parsed, err := url.Parse(cfg.Endpoint); err == nil {
		status.EndpointHost = parsed.Host
	}

	if info, err := inspectCertificate(cfg); err == nil && info.present {
		notAfter := info.notAfter
		status.CertPresent = true
		status.CertSubject = info.subject
		status.CertNotAfter = &notAfter
		status.CertDaysLeft = int(notAfter.Sub(now).Hours() / 24)
		status.RotationWarning = notAfter.Sub(now) < rotationWindow
	}

	state := readRetryState(retryStatePath(spool.Path()))
	status.LastErrorKind = state.Kind
	if !state.Next.IsZero() {
		next := state.Next
		status.NextRetry = &next
	}

	if entries, err := spool.Len(); err == nil {
		status.SpoolEntries = entries
	}
	status.SpoolDropped = spool.Dropped()

	return status
}

// Validation is the non-secret result of VALIDATE_SIEM_CONFIG (ADR 0021 §8):
// stable error classes only, never paths, tokens or key material.
type Validation struct {
	Valid    bool     `json:"valid"`
	Errors   []string `json:"errors,omitempty"`
	Warnings []string `json:"warnings,omitempty"`
}

// ValidateConfig checks the host-local config and the TLS material without
// sending anything. It reuses the sender's own TLS loading, so a config that
// validates here is exactly the config a send would accept.
func ValidateConfig(cfg Config) Validation {
	cfg = cfg.normalized()
	validation := Validation{}

	if err := cfg.validate(); err != nil {
		validation.Errors = append(validation.Errors, string(ErrorKindOf(err)))
	}
	if cfg.CertFile != "" || cfg.KeyFile != "" || cfg.CAFile != "" {
		if _, err := tlsConfigFor(cfg); err != nil && len(validation.Errors) == 0 {
			validation.Errors = append(validation.Errors, string(ErrorKindOf(err)))
		}
	}

	if info, err := inspectCertificate(cfg); err == nil && info.present {
		if info.notAfter.Sub(time.Now()) < rotationWindow {
			validation.Warnings = append(validation.Warnings, string(ErrCertExpiring))
		}
	}

	validation.Valid = len(validation.Errors) == 0
	return validation
}

type certInfo struct {
	present  bool
	subject  string
	notAfter time.Time
}

// inspectCertificate reads only the public certificate. The private key is
// never opened here, so status and validation cannot leak it.
func inspectCertificate(cfg Config) (certInfo, error) {
	if cfg.CertFile == "" {
		return certInfo{}, nil
	}
	data, err := os.ReadFile(cfg.CertFile)
	if err != nil {
		return certInfo{}, err
	}
	block, _ := pem.Decode(data)
	if block == nil {
		return certInfo{}, errors.New("siem: client certificate is not PEM")
	}
	leaf, err := x509.ParseCertificate(block.Bytes)
	if err != nil {
		return certInfo{}, err
	}
	return certInfo{present: true, subject: leaf.Subject.String(), notAfter: leaf.NotAfter}, nil
}
