package siem

import (
	"context"
	"errors"
	"fmt"
	"time"
)

// Sender delivers one batch to the endpoint. Injected so tests never touch
// the network.
type Sender func(ctx context.Context, endpoint, authToken string, batch [][]byte) error

// Gate is evaluated before every send. A false gate (kill switch, policy
// change) blocks forwarding immediately; local auditing is unaffected.
type Gate func() bool

// Backoff produces capped exponential retry delays. The first retry waits
// Initial, each further retry multiplies by Factor until Max is reached.
type Backoff struct {
	Initial  time.Duration
	Factor   time.Duration
	Max      time.Duration
	attempts int
}

// Next returns the delay before the next retry attempt.
func (b *Backoff) Next() time.Duration {
	b.attempts++
	delay := b.Initial
	for i := 1; i < b.attempts; i++ {
		delay *= max(b.Factor, 1)
		if delay >= b.Max {
			return b.Max
		}
	}
	if delay > b.Max {
		delay = b.Max
	}
	return delay
}

// Reset clears the retry state after a successful send.
func (b *Backoff) Reset() {
	b.attempts = 0
}

// Forwarder batches spooled audit events and delivers them through Sender.
// Every failure path is explicit: an undeliverable batch stays in the spool
// and surfaces as an error; nothing is ever dropped silently except by the
// documented spool cap.
type Forwarder struct {
	cfg     Config
	spool   *Spool
	send    Sender
	gate    Gate
	backoff Backoff
}

// NewForwarder wires a forwarder. sender is required; gate may be nil.
func NewForwarder(cfg Config, spool *Spool, sender Sender, gate Gate) (*Forwarder, error) {
	if spool == nil {
		return nil, errors.New("siem: nil spool")
	}
	if sender == nil {
		return nil, errors.New("siem: nil sender")
	}
	return &Forwarder{
		cfg:     cfg.normalized(),
		spool:   spool,
		send:    sender,
		gate:    gate,
		backoff: Backoff{Initial: 30 * time.Second, Factor: 2, Max: 10 * time.Minute},
	}, nil
}

// Enqueue spools one JSONL event for later delivery.
func (f *Forwarder) Enqueue(event []byte) error {
	return f.spool.Append(event)
}

// TryForward delivers at most one batch from the spool. It returns the
// number of events sent; an error means the batch stays spooled and the
// caller should retry after the backoff returned in the error chain.
func (f *Forwarder) TryForward(ctx context.Context) (int, error) {
	if !f.cfg.Enabled {
		return 0, nil
	}
	if f.gate != nil && !f.gate() {
		return 0, nil
	}
	if f.cfg.Endpoint == "" {
		return 0, errors.New("siem: no endpoint configured")
	}

	pending, err := f.spool.Pending()
	if err != nil {
		return 0, fmt.Errorf("siem: read spool: %w", err)
	}
	if len(pending) == 0 {
		return 0, nil
	}
	batch := pending
	if len(batch) > f.cfg.BatchSize {
		batch = batch[:f.cfg.BatchSize]
	}

	if err := f.send(ctx, f.cfg.Endpoint, f.cfg.AuthToken, batch); err != nil {
		return 0, fmt.Errorf("siem: forward failed, retry in %s: %w", f.backoff.Next(), err)
	}
	if err := f.spool.TruncateFirst(len(batch)); err != nil {
		return len(batch), fmt.Errorf("siem: sent but spool truncate failed: %w", err)
	}
	f.backoff.Reset()
	return len(batch), nil
}
