package siem

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math/rand/v2"
	"os"
	"time"
)

// Sender delivers one batch; transport, auth mode and TLS material are bound
// at construction by NewSender. Injected so tests never touch the network.
type Sender func(ctx context.Context, batch [][]byte) error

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

// retryState is persisted next to the spool so the backoff survives a host
// restart instead of firing a fresh attempt on every Chrome launch. Kind keeps
// the last error class visible to GET_SIEM_STATUS across restarts.
type retryState struct {
	Next     time.Time `json:"next"`
	Attempts int       `json:"attempts"`
	Kind     string    `json:"kind,omitempty"`
}

// retryStatePath is the schedule file next to the spool.
func retryStatePath(spoolPath string) string {
	return spoolPath + ".retry"
}

// readRetryState loads the persisted schedule. Missing or unreadable state
// means a clean backoff, never an error.
func readRetryState(path string) retryState {
	var state retryState
	data, err := os.ReadFile(path)
	if err != nil {
		return state
	}
	if json.Unmarshal(data, &state) != nil {
		return retryState{}
	}
	return state
}

// Forwarder batches spooled audit events and delivers them through Sender.
// Every failure path is explicit: an undeliverable batch stays in the spool
// and surfaces as a classified error; nothing is ever dropped silently except
// by the documented spool cap.
type Forwarder struct {
	cfg     Config
	spool   *Spool
	send    Sender
	gate    Gate
	backoff Backoff
	now     func() time.Time
	jitter  func(time.Duration) time.Duration
	state   retryState
}

// NewForwarder wires a forwarder. sender is required; gate may be nil.
func NewForwarder(cfg Config, spool *Spool, sender Sender, gate Gate) (*Forwarder, error) {
	if spool == nil {
		return nil, errors.New("siem: nil spool")
	}
	if sender == nil {
		return nil, errors.New("siem: nil sender")
	}
	f := &Forwarder{
		cfg:     cfg.normalized(),
		spool:   spool,
		send:    sender,
		gate:    gate,
		backoff: Backoff{Initial: 30 * time.Second, Factor: 2, Max: 10 * time.Minute},
		now:     time.Now,
		jitter:  applyJitter,
	}
	f.loadState()
	return f, nil
}

// applyJitter spreads retries so a fleet does not hit the endpoint in
// lockstep after an outage.
func applyJitter(delay time.Duration) time.Duration {
	if delay <= 0 {
		return 0
	}
	half := delay / 2
	return half + time.Duration(rand.Int64N(int64(half)+1))
}

// Enqueue spools one JSONL event for later delivery.
func (f *Forwarder) Enqueue(event []byte) error {
	return f.spool.Append(event)
}

// TryForward delivers at most one batch from the spool. It returns the
// number of events sent; an error means the batch stays spooled and the
// caller should retry after the backoff named in the error chain. Before the
// persisted next-attempt time the call is a no-op, so batches cannot turn
// into a retry storm.
func (f *Forwarder) TryForward(ctx context.Context) (int, error) {
	if !f.cfg.Enabled {
		return 0, nil
	}
	if f.gate != nil && !f.gate() {
		return 0, nil
	}
	if err := f.cfg.validate(); err != nil {
		return 0, err
	}
	if f.now().Before(f.state.Next) {
		return 0, nil
	}

	pending, err := f.spool.Pending()
	if err != nil {
		return 0, &SendError{Kind: ErrSpoolIO, Err: fmt.Errorf("read spool: %w", err)}
	}
	if len(pending) == 0 {
		return 0, nil
	}
	batch := pending
	if len(batch) > f.cfg.BatchSize {
		batch = batch[:f.cfg.BatchSize]
	}

	if err := f.send(ctx, batch); err != nil {
		sendErr := classifyTransportError(err)
		retryIn := f.scheduleRetry(sendErr)
		return 0, fmt.Errorf("siem: forward failed, retry in %s: %w", retryIn, sendErr)
	}
	if err := f.spool.TruncateFirst(len(batch)); err != nil {
		return len(batch), &SendError{Kind: ErrSpoolIO, Err: fmt.Errorf("sent but spool truncate failed: %w", err)}
	}
	f.resetRetry()
	return len(batch), nil
}

// scheduleRetry computes, persists and returns the delay before the next
// attempt. Terminal failures (expired cert, 4xx, bad config) stay spooled and
// are retried only at the slowest cadence, never in a tight loop.
func (f *Forwarder) scheduleRetry(sendErr *SendError) time.Duration {
	delay := f.jitter(f.backoff.Next())
	if sendErr.RetryAfter > delay {
		delay = sendErr.RetryAfter
	}
	if !sendErr.Retryable {
		delay = f.backoff.Max
	}
	f.state = retryState{Next: f.now().Add(delay), Attempts: f.backoff.attempts, Kind: string(sendErr.Kind)}
	f.saveState()
	return delay
}

func (f *Forwarder) resetRetry() {
	f.backoff.Reset()
	f.state = retryState{}
	_ = os.Remove(f.statePath())
}

func (f *Forwarder) statePath() string {
	return retryStatePath(f.spool.Path())
}

func (f *Forwarder) loadState() {
	f.state = readRetryState(f.statePath())
	// Keep growing the delay across host restarts.
	if f.state.Attempts > 0 {
		f.backoff.attempts = f.state.Attempts
	}
}

func (f *Forwarder) saveState() {
	data, err := json.Marshal(f.state)
	if err != nil {
		return
	}
	// Persisting the schedule is best effort: losing it costs one extra
	// attempt after a crash, never an event.
	_ = writeFileAtomic(f.statePath(), data)
}
