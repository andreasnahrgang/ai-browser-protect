package siem

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

func testSpool(t *testing.T, max int) *Spool {
	t.Helper()
	path := filepath.Join(t.TempDir(), "spool.jsonl")
	s, err := OpenSpool(path, max)
	if err != nil {
		t.Fatalf("OpenSpool: %v", err)
	}
	return s
}

func mustAppend(t *testing.T, s *Spool, events ...string) {
	t.Helper()
	for _, e := range events {
		if err := s.Append([]byte(e)); err != nil {
			t.Fatalf("Append(%q): %v", e, err)
		}
	}
}

func TestConfigNormalizationClampsInvalidValues(t *testing.T) {
	c := Config{BatchSize: 0, MaxSpoolEntries: 1}.normalized()
	if c.BatchSize != DefaultBatchSize {
		t.Fatalf("BatchSize = %d, want default %d", c.BatchSize, DefaultBatchSize)
	}
	if c.MaxSpoolEntries != DefaultMaxSpoolEntries {
		t.Fatalf("MaxSpoolEntries = %d, want default %d", c.MaxSpoolEntries, DefaultMaxSpoolEntries)
	}
	if (Config{Enabled: false}).normalized().Enabled {
		t.Fatal("normalized config must stay opt-in off")
	}
}

func TestSpoolPersistsAcrossReopen(t *testing.T) {
	path := filepath.Join(t.TempDir(), "nested", "spool.jsonl")
	s1, err := OpenSpool(path, 100)
	if err != nil {
		t.Fatalf("OpenSpool: %v", err)
	}
	mustAppend(t, s1, `{"id":1}`, `{"id":2}`)

	s2, err := OpenSpool(path, 100)
	if err != nil {
		t.Fatalf("reopen: %v", err)
	}
	pending, err := s2.Pending()
	if err != nil {
		t.Fatalf("Pending: %v", err)
	}
	if len(pending) != 2 || string(pending[0]) != `{"id":1}` || string(pending[1]) != `{"id":2}` {
		t.Fatalf("pending = %v, want both events in order", pending)
	}
}

func TestSpoolCapDropsOldestAndCounts(t *testing.T) {
	s := testSpool(t, 10)
	for i := 0; i < 15; i++ {
		mustAppend(t, s, `{"id":`+string(rune('0'+i))+`}`)
	}
	pending, err := s.Pending()
	if err != nil {
		t.Fatalf("Pending: %v", err)
	}
	if len(pending) != 10 {
		t.Fatalf("len = %d, want cap 10", len(pending))
	}
	if s.Dropped() != 5 {
		t.Fatalf("dropped = %d, want 5", s.Dropped())
	}
	if string(pending[0]) != `{"id":5}` {
		t.Fatalf("oldest kept = %s, want id 5", pending[0])
	}
}

func TestSpoolRejectsMalformedEvents(t *testing.T) {
	s := testSpool(t, 10)
	if err := s.Append([]byte("")); err == nil {
		t.Fatal("empty event must be rejected")
	}
	if err := s.Append([]byte("{\"id\":1}\n{\"id\":2}")); err == nil {
		t.Fatal("multi-line event must be rejected")
	}
	pending, _ := s.Pending()
	if len(pending) != 0 {
		t.Fatalf("rejected events must not be spooled, got %d", len(pending))
	}
}

func TestSpoolTruncateFirst(t *testing.T) {
	s := testSpool(t, 10)
	mustAppend(t, s, `{"id":1}`, `{"id":2}`, `{"id":3}`)
	if err := s.TruncateFirst(2); err != nil {
		t.Fatalf("TruncateFirst: %v", err)
	}
	pending, _ := s.Pending()
	if len(pending) != 1 || string(pending[0]) != `{"id":3}` {
		t.Fatalf("pending = %v, want only the third event", pending)
	}
}

func TestForwardSendsBatchesAndTruncates(t *testing.T) {
	s := testSpool(t, 100)
	cfg := Config{Enabled: true, Endpoint: "https://siem.example/ingest", AuthToken: "t", BatchSize: 2}
	var sent [][][]byte
	f, err := NewForwarder(cfg, s, func(_ context.Context, _, _ string, batch [][]byte) error {
		sent = append(sent, batch)
		return nil
	}, nil)
	if err != nil {
		t.Fatalf("NewForwarder: %v", err)
	}
	mustAppend(t, s, `{"id":1}`, `{"id":2}`, `{"id":3}`)

	n, err := f.TryForward(context.Background())
	if err != nil || n != 2 {
		t.Fatalf("TryForward = (%d, %v), want (2, nil)", n, err)
	}
	n, err = f.TryForward(context.Background())
	if err != nil || n != 1 {
		t.Fatalf("second TryForward = (%d, %v), want (1, nil)", n, err)
	}
	if len(sent) != 2 || len(sent[0]) != 2 || len(sent[1]) != 1 {
		t.Fatalf("batches = %v, want [2,1]", sent)
	}
	if left, _ := s.Len(); left != 0 {
		t.Fatalf("spool not drained, %d left", left)
	}
}

func TestForwardFailureKeepsSpoolAndReportsBackoff(t *testing.T) {
	s := testSpool(t, 100)
	cfg := Config{Enabled: true, Endpoint: "https://siem.example/ingest", AuthToken: "t"}
	calls := 0
	f, err := NewForwarder(cfg, s, func(_ context.Context, _, _ string, _ [][]byte) error {
		calls++
		if calls == 1 {
			return errors.New("endpoint unavailable")
		}
		return nil
	}, nil)
	if err != nil {
		t.Fatalf("NewForwarder: %v", err)
	}
	mustAppend(t, s, `{"id":1}`)

	if _, err := f.TryForward(context.Background()); err == nil {
		t.Fatal("first TryForward must fail")
	} else if !strings.Contains(err.Error(), "retry in") {
		t.Fatalf("error must name the backoff: %v", err)
	}
	if left, _ := s.Len(); left != 1 {
		t.Fatalf("failed batch must stay spooled, %d left", left)
	}

	if n, err := f.TryForward(context.Background()); err != nil || n != 1 {
		t.Fatalf("retry TryForward = (%d, %v), want (1, nil)", n, err)
	}
	if left, _ := s.Len(); left != 0 {
		t.Fatalf("spool not drained after retry, %d left", left)
	}
}

func TestForwardBlockedByGateAndDisabled(t *testing.T) {
	cfgOn := Config{Enabled: true, Endpoint: "https://siem.example/ingest"}
	calls := 0
	sender := func(_ context.Context, _, _ string, _ [][]byte) error {
		calls++
		return nil
	}

	s := testSpool(t, 100)
	f, err := NewForwarder(cfgOn, s, sender, func() bool { return false })
	if err != nil {
		t.Fatalf("NewForwarder: %v", err)
	}
	mustAppend(t, s, `{"id":1}`)
	if n, err := f.TryForward(context.Background()); err != nil || n != 0 {
		t.Fatalf("gated TryForward = (%d, %v), want (0, nil)", n, err)
	}
	if calls != 0 {
		t.Fatalf("gate must block sending, sender called %d times", calls)
	}
	if left, _ := s.Len(); left != 1 {
		t.Fatalf("gated event must stay spooled, %d left", left)
	}

	s2 := testSpool(t, 100)
	f2, err := NewForwarder(Config{Enabled: false}, s2, sender, nil)
	if err != nil {
		t.Fatalf("NewForwarder: %v", err)
	}
	mustAppend(t, s2, `{"id":1}`)
	if n, err := f2.TryForward(context.Background()); err != nil || n != 0 {
		t.Fatalf("disabled TryForward = (%d, %v), want (0, nil)", n, err)
	}
	if calls != 0 {
		t.Fatalf("disabled forwarder must not send, sender called %d times", calls)
	}
}

func TestForwardRejectsBadWiring(t *testing.T) {
	s := testSpool(t, 10)
	if _, err := NewForwarder(Config{Enabled: true}, nil, func(context.Context, string, string, [][]byte) error { return nil }, nil); err == nil {
		t.Fatal("nil spool must be rejected")
	}
	if _, err := NewForwarder(Config{Enabled: true}, s, nil, nil); err == nil {
		t.Fatal("nil sender must be rejected")
	}
}

func TestForwardRequiresEndpoint(t *testing.T) {
	s := testSpool(t, 100)
	f, err := NewForwarder(Config{Enabled: true}, s, func(context.Context, string, string, [][]byte) error { return nil }, nil)
	if err != nil {
		t.Fatalf("NewForwarder: %v", err)
	}
	mustAppend(t, s, `{"id":1}`)
	if _, err := f.TryForward(context.Background()); err == nil {
		t.Fatal("missing endpoint must fail explicitly, not silently skip")
	}
}

func TestBackoffCappedAndReset(t *testing.T) {
	b := Backoff{Initial: 30 * time.Second, Factor: 2, Max: 5 * time.Minute}
	want := []time.Duration{30 * time.Second, time.Minute, 2 * time.Minute, 4 * time.Minute, 5 * time.Minute, 5 * time.Minute}
	for i, w := range want {
		if got := b.Next(); got != w {
			t.Fatalf("Next %d = %s, want %s", i, got, w)
		}
	}
	b.Reset()
	if got := b.Next(); got != 30*time.Second {
		t.Fatalf("after Reset Next = %s, want initial 30s", got)
	}
}

func TestSpoolFilePermissions(t *testing.T) {
	s := testSpool(t, 100)
	mustAppend(t, s, `{"id":1}`)
	info, err := os.Stat(s.path)
	if err != nil {
		t.Fatalf("stat: %v", err)
	}
	if runtime.GOOS == "windows" {
		// Windows reports no POSIX permission bits (Perm() is 0666 for
		// regular files); ACLs govern there. The 0600 intent is POSIX-only.
		t.Skip("POSIX permission bits are not reported on Windows")
	}
	if perm := info.Mode().Perm(); perm != 0o600 {
		t.Fatalf("spool permissions = %o, want 600 (audit metadata stays local-only)", perm)
	}
}
