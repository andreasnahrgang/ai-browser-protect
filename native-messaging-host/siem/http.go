package siem

import (
	"bytes"
	"context"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"time"
)

// ErrorKind is the stable classification of a forwarding failure (ADR 0021
// §5). Only the retryable kinds are retried by the forwarder.
type ErrorKind string

const (
	ErrConfigInvalid ErrorKind = "config_invalid"
	ErrCertMissing   ErrorKind = "cert_missing"
	ErrCertExpired   ErrorKind = "cert_expired"
	ErrTLSHandshake  ErrorKind = "tls_handshake"
	ErrCAUnknown     ErrorKind = "ca_unknown"
	ErrDNS           ErrorKind = "dns"
	ErrConnect       ErrorKind = "connect"
	ErrRedirect      ErrorKind = "redirect"
	ErrHTTP4xx       ErrorKind = "http_4xx"
	ErrHTTP429       ErrorKind = "http_429"
	ErrHTTP5xx       ErrorKind = "http_5xx"
	ErrSpoolIO       ErrorKind = "spool_io"

	// ErrCertExpiring is a warning, not a send failure: the certificate still
	// works but rotates within 30 days (ADR 0021 §7).
	ErrCertExpiring ErrorKind = "cert_expiring"
)

// SendError carries the failure class and whether a retry can help. Events
// stay spooled on every path; nothing falls back to unauthenticated sending.
type SendError struct {
	Kind       ErrorKind
	Retryable  bool
	RetryAfter time.Duration
	Err        error
}

func (e *SendError) Error() string {
	if e.Err != nil {
		return fmt.Sprintf("siem: %s: %v", e.Kind, e.Err)
	}
	return "siem: " + string(e.Kind)
}

func (e *SendError) Unwrap() error { return e.Err }

// ErrorKindOf reports the classification of err, or "" when it is untyped.
func ErrorKindOf(err error) ErrorKind {
	var sendErr *SendError
	if errors.As(err, &sendErr) {
		return sendErr.Kind
	}
	return ""
}

func configInvalid(format string, args ...any) *SendError {
	return &SendError{Kind: ErrConfigInvalid, Err: fmt.Errorf(format, args...)}
}

func certMissing(format string, args ...any) *SendError {
	return &SendError{Kind: ErrCertMissing, Err: fmt.Errorf(format, args...)}
}

var errRedirect = errors.New("siem: redirects are not followed")

// NewSender builds the hardened HTTPS sender: own client with a per-attempt
// timeout, HTTPS-only endpoint, no redirect following, TLS >= 1.2 and, when
// configured, a host-local client certificate and pinned CA (ADR 0021 §4).
func NewSender(cfg Config) (Sender, error) {
	cfg = cfg.normalized()
	if err := cfg.validate(); err != nil {
		return nil, err
	}
	client, err := newClient(cfg)
	if err != nil {
		return nil, err
	}
	endpoint, mode, token := cfg.Endpoint, cfg.AuthMode, cfg.AuthToken
	return func(ctx context.Context, batch [][]byte) error {
		var body bytes.Buffer
		for i, event := range batch {
			if i > 0 {
				body.WriteByte('\n')
			}
			body.Write(event)
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, &body)
		if err != nil {
			return &SendError{Kind: ErrConfigInvalid, Err: err}
		}
		req.Header.Set("Content-Type", "application/x-ndjson")
		if mode == AuthModeBearer {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		resp, err := client.Do(req)
		if err != nil {
			return classifyTransportError(err)
		}
		defer resp.Body.Close()
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4<<10))
		if resp.StatusCode < 200 || resp.StatusCode > 299 {
			return statusError(resp)
		}
		return nil
	}, nil
}

// newClient builds the client once per sender. Loading the key pair per
// audit batch keeps certificate rotation working without a host restart.
func newClient(cfg Config) (*http.Client, error) {
	tlsCfg, err := tlsConfigFor(cfg)
	if err != nil {
		return nil, err
	}
	transport := &http.Transport{
		Proxy:             http.ProxyFromEnvironment,
		ForceAttemptHTTP2: true,
		TLSClientConfig:   tlsCfg,
	}
	return &http.Client{
		Transport: transport,
		Timeout:   cfg.Timeout,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return errRedirect
		},
	}, nil
}

// tlsConfigFor builds the client TLS config from host-local material. It is
// shared with ValidateConfig, so validation checks exactly what a send loads.
func tlsConfigFor(cfg Config) (*tls.Config, error) {
	tlsCfg := &tls.Config{MinVersion: tls.VersionTLS12}
	if cfg.CertFile != "" || cfg.KeyFile != "" {
		if cfg.CertFile == "" || cfg.KeyFile == "" {
			return nil, certMissing("certFile and keyFile must be set together")
		}
		cert, err := loadClientCert(cfg)
		if err != nil {
			return nil, err
		}
		tlsCfg.Certificates = []tls.Certificate{cert}
	}
	if cfg.CAFile != "" {
		pool, err := loadCAPool(cfg.CAFile)
		if err != nil {
			return nil, err
		}
		tlsCfg.RootCAs = pool // pinned: system roots are not consulted
	}
	return tlsCfg, nil
}

// loadClientCert loads and time-checks the host-local client certificate. An
// expired certificate is a terminal cert_expired error, never a fallback.
func loadClientCert(cfg Config) (tls.Certificate, error) {
	cert, err := tls.LoadX509KeyPair(cfg.CertFile, cfg.KeyFile)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) || errors.Is(err, os.ErrPermission) {
			return tls.Certificate{}, certMissing("client certificate unavailable: %v", err)
		}
		return tls.Certificate{}, &SendError{Kind: ErrTLSHandshake, Err: fmt.Errorf("load client key pair: %w", err)}
	}
	leaf, err := x509.ParseCertificate(cert.Certificate[0])
	if err != nil {
		return tls.Certificate{}, &SendError{Kind: ErrTLSHandshake, Err: fmt.Errorf("parse client certificate: %w", err)}
	}
	now := time.Now()
	if now.After(leaf.NotAfter) {
		return tls.Certificate{}, &SendError{Kind: ErrCertExpired, Err: fmt.Errorf("client certificate expired at %s", leaf.NotAfter.Format(time.RFC3339))}
	}
	if now.Before(leaf.NotBefore) {
		return tls.Certificate{}, &SendError{Kind: ErrCertExpired, Err: fmt.Errorf("client certificate not valid before %s", leaf.NotBefore.Format(time.RFC3339))}
	}
	return cert, nil
}

// loadCAPool reads the pinned server CA. A bundle without a certificate is
// ca_unknown, not a silent fallback to the system roots.
func loadCAPool(path string) (*x509.CertPool, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, certMissing("CA bundle unavailable: %v", err)
	}
	pool := x509.NewCertPool()
	if !pool.AppendCertsFromPEM(raw) {
		return nil, &SendError{Kind: ErrCAUnknown, Err: fmt.Errorf("CA bundle %s contains no certificate", path)}
	}
	return pool, nil
}

func classifyTransportError(err error) *SendError {
	var sendErr *SendError
	if errors.As(err, &sendErr) {
		return sendErr
	}
	if errors.Is(err, errRedirect) {
		return &SendError{Kind: ErrRedirect, Err: err}
	}
	var certErr *tls.CertificateVerificationError
	if errors.As(err, &certErr) {
		var unknown x509.UnknownAuthorityError
		if errors.As(certErr.Err, &unknown) {
			return &SendError{Kind: ErrCAUnknown, Err: err}
		}
		var invalid x509.CertificateInvalidError
		if errors.As(certErr.Err, &invalid) && invalid.Reason == x509.Expired {
			return &SendError{Kind: ErrCertExpired, Err: err}
		}
		return &SendError{Kind: ErrTLSHandshake, Err: err}
	}
	var dnsErr *net.DNSError
	if errors.As(err, &dnsErr) {
		return &SendError{Kind: ErrDNS, Retryable: true, Err: err}
	}
	var netErr net.Error
	if errors.Is(err, context.DeadlineExceeded) || (errors.As(err, &netErr) && netErr.Timeout()) {
		return &SendError{Kind: ErrConnect, Retryable: true, Err: err}
	}
	var urlErr *url.Error
	if errors.As(err, &urlErr) {
		return &SendError{Kind: ErrConnect, Retryable: true, Err: err}
	}
	return &SendError{Kind: ErrConnect, Retryable: true, Err: err}
}

func statusError(resp *http.Response) *SendError {
	status := resp.StatusCode
	switch {
	case status == http.StatusTooManyRequests:
		return &SendError{Kind: ErrHTTP429, Retryable: true, RetryAfter: parseRetryAfter(resp.Header.Get("Retry-After")), Err: fmt.Errorf("endpoint returned status %d", status)}
	case status >= 500:
		return &SendError{Kind: ErrHTTP5xx, Retryable: true, Err: fmt.Errorf("endpoint returned status %d", status)}
	default:
		return &SendError{Kind: ErrHTTP4xx, Err: fmt.Errorf("endpoint returned status %d", status)}
	}
}

// parseRetryAfter honours both forms of the header; an unparsable value
// simply leaves the backoff in charge.
func parseRetryAfter(value string) time.Duration {
	if value == "" {
		return 0
	}
	if seconds, err := strconv.Atoi(value); err == nil && seconds > 0 {
		return time.Duration(seconds) * time.Second
	}
	if when, err := http.ParseTime(value); err == nil {
		if delay := time.Until(when); delay > 0 {
			return delay
		}
	}
	return 0
}
