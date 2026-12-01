// Package siem implements the optional, policy-gated SIEM forwarding of
// metadata-only audit events (ADR 0007, stage 2a).
//
// The forwarder lives in the native messaging host, not in the extension:
// the extension stays free of network egress for audit data, and the host is
// already the policy-controlled enterprise component. Forwarding is opt-in
// (default off), batches events, retries with capped exponential backoff,
// and spools locally while the endpoint is unavailable. The kill-switch gate
// is evaluated before every send; local auditing is never affected.
package siem

// Config is the policy-controlled forwarding configuration. No prompt,
// response, or original PII value ever reaches this package.
type Config struct {
	Enabled         bool   // opt-in; default false
	Endpoint        string // authenticated webhook URL (https)
	AuthToken       string // bearer token; empty disables sending
	BatchSize       int    // events per request
	MaxSpoolEntries int    // hard spool cap; oldest entries drop first
}

const (
	DefaultBatchSize       = 100
	DefaultMaxSpoolEntries = 10000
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
	}
}

// normalized clamps unset or invalid fields to the defaults.
func (c Config) normalized() Config {
	if c.BatchSize < minBatchSize {
		c.BatchSize = DefaultBatchSize
	}
	if c.MaxSpoolEntries < minSpoolEntries {
		c.MaxSpoolEntries = DefaultMaxSpoolEntries
	}
	return c
}
