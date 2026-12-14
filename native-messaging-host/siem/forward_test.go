package siem

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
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

func okSender(t *testing.T, calls *int) Sender {
	t.Helper()
	return func(context.Context, [][]byte) error {
		*calls++
		return nil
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
	if c.AuthMode != AuthModeBearer {
		t.Fatalf("AuthMode = %q, want default %q", c.AuthMode, AuthModeBearer)
	}
	if c.Timeout != DefaultTimeout {
		t.Fatalf("Timeout = %s, want default %s", c.Timeout, DefaultTimeout)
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
		mustAppend(t, s, `{"id":`+strconv.Itoa(i)+`}`)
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
	if err := s.Append([]byte("not json")); err == nil {
		t.Fatal("non-JSON event must be rejected before it reaches the spool")
	}
	pending, _ := s.Pending()
	if len(pending) != 0 {
		t.Fatalf("rejected events must not be spooled, got %d", len(pending))
	}
}

func TestSpoolBatchAppendIsSingleWrite(t *testing.T) {
	s := testSpool(t, 10)
	if err := s.AppendBatch([][]byte{[]byte(`{"id":1}`), []byte(`{"id":2}`), []byte(`{"id":3}`)}); err != nil {
		t.Fatalf("AppendBatch: %v", err)
	}
	pending, err := s.Pending()
	if err != nil {
		t.Fatalf("Pending: %v", err)
	}
	if len(pending) != 3 || string(pending[2]) != `{"id":3}` {
		t.Fatalf("pending = %v, want all three events", pending)
	}
	// An invalid event rejects the whole batch: no partial append.
	if err := s.AppendBatch([][]byte{[]byte(`{"id":4}`), []byte(`bad`)}); err == nil {
		t.Fatal("invalid event in batch must reject the batch")
	}
	if pending, _ := s.Pending(); len(pending) != 3 {
		t.Fatalf("batch must be all-or-nothing, got %d events", len(pending))
	}
}

func TestSpoolSurvivesSimulatedCrash(t *testing.T) {
	path := filepath.Join(t.TempDir(), "spool.jsonl")
	s, err := OpenSpool(path, 10)
	if err != nil {
		t.Fatalf("OpenSpool: %v", err)
	}
	mustAppend(t, s, `{"id":1}`, `{"id":2}`)

	// A crash mid-write leaves a torn line without the trailing newline.
	f, err := os.OpenFile(path, os.O_WRONLY|os.O_APPEND, 0o600)
	if err != nil {
		t.Fatalf("open spool: %v", err)
	}
	if _, err := f.WriteString(`{"id":3,"tor`); err != nil {
		t.Fatalf("torn write: %v", err)
	}
	f.Close()

	reopened, err := OpenSpool(path, 10)
	if err != nil {
		t.Fatalf("reopen: %v", err)
	}
	pending, err := reopened.Pending()
	if err != nil {
		t.Fatalf("Pending after crash: %v", err)
	}
	if len(pending) != 2 || string(pending[1]) != `{"id":2}` {
		t.Fatalf("pending = %v, want the two intact events", pending)
	}
	if reopened.Corrupt() != 1 {
		t.Fatalf("corrupt = %d, want 1 isolated line", reopened.Corrupt())
	}
	// Appending after the crash must not preserve the torn line.
	mustAppend(t, reopened, `{"id":4}`)
	reopened2, _ := OpenSpool(path, 10)
	pending, _ = reopened2.Pending()
	if len(pending) != 3 || string(pending[2]) != `{"id":4}` {
		t.Fatalf("pending = %v, want clean spool after rewrite", pending)
	}
}

func TestSpoolAtomicWritesLeaveNoTempFiles(t *testing.T) {
	path := filepath.Join(t.TempDir(), "spool.jsonl")
	s, err := OpenSpool(path, 10)
	if err != nil {
		t.Fatalf("OpenSpool: %v", err)
	}
	mustAppend(t, s, `{"id":1}`, `{"id":2}`, `{"id":3}`)
	if err := s.TruncateFirst(2); err != nil {
		t.Fatalf("TruncateFirst: %v", err)
	}
	entries, err := os.ReadDir(filepath.Dir(path))
	if err != nil {
		t.Fatalf("readdir: %v", err)
	}
	for _, entry := range entries {
		if strings.Contains(entry.Name(), ".tmp-") {
			t.Fatalf("leftover temp file %q after atomic write", entry.Name())
		}
	}
	if pending, _ := s.Pending(); len(pending) != 1 {
		t.Fatalf("pending = %v, want only the third event", pending)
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
	f, err := NewForwarder(cfg, s, func(_ context.Context, batch [][]byte) error {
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

func TestForwardFailureKeepsSpoolAndAppliesBackoff(t *testing.T) {
	s := testSpool(t, 100)
	cfg := Config{Enabled: true, Endpoint: "https://siem.example/ingest", AuthToken: "t"}
	clock := time.Date(2026, 12, 14, 12, 0, 0, 0, time.UTC)
	calls := 0
	f, err := NewForwarder(cfg, s, func(_ context.Context, _ [][]byte) error {
		calls++
		if calls == 1 {
			return errors.New("endpoint unavailable")
		}
		return nil
	}, nil)
	if err != nil {
		t.Fatalf("NewForwarder: %v", err)
	}
	f.now = func() time.Time { return clock }
	f.jitter = func(d time.Duration) time.Duration { return d }
	mustAppend(t, s, `{"id":1}`)

	if _, err := f.TryForward(context.Background()); err == nil {
		t.Fatal("first TryForward must fail")
	} else if !strings.Contains(err.Error(), "retry in 30s") {
		t.Fatalf("error must name the applied backoff: %v", err)
	}
	if left, _ := s.Len(); left != 1 {
		t.Fatalf("failed batch must stay spooled, %d left", left)
	}

	// Within the backoff window the sender is not called again.
	if n, err := f.TryForward(context.Background()); err != nil || n != 0 {
		t.Fatalf("early retry = (%d, %v), want (0, nil)", n, err)
	}
	if calls != 1 {
		t.Fatalf("sender called %d times during backoff, want 1", calls)
	}

	clock = clock.Add(31 * time.Second)
	if n, err := f.TryForward(context.Background()); err != nil || n != 1 {
		t.Fatalf("retry after backoff = (%d, %v), want (1, nil)", n, err)
	}
	if left, _ := s.Len(); left != 0 {
		t.Fatalf("spool not drained after retry, %d left", left)
	}
}

func TestForwardBackoffPersistsAcrossRestart(t *testing.T) {
	path := filepath.Join(t.TempDir(), "spool.jsonl")
	s, err := OpenSpool(path, 100)
	if err != nil {
		t.Fatalf("OpenSpool: %v", err)
	}
	cfg := Config{Enabled: true, Endpoint: "https://siem.example/ingest", AuthToken: "t"}
	calls := 0
	f, err := NewForwarder(cfg, s, func(context.Context, [][]byte) error {
		calls++
		return errors.New("endpoint unavailable")
	}, nil)
	if err != nil {
		t.Fatalf("NewForwarder: %v", err)
	}
	mustAppend(t, s, `{"id":1}`)
	if _, err := f.TryForward(context.Background()); err == nil {
		t.Fatal("first TryForward must fail")
	}

	// A new forwarder (host restart) must honour the persisted next attempt.
	reopened, _ := OpenSpool(path, 100)
	f2, err := NewForwarder(cfg, reopened, func(context.Context, [][]byte) error {
		calls++
		return nil
	}, nil)
	if err != nil {
		t.Fatalf("NewForwarder: %v", err)
	}
	if n, err := f2.TryForward(context.Background()); err != nil || n != 0 {
		t.Fatalf("restarted forwarder = (%d, %v), want deferred (0, nil)", n, err)
	}
	if calls != 1 {
		t.Fatalf("sender called %d times, want the persisted backoff to suppress the retry", calls)
	}
}

func TestForwardTerminalErrorDoesNotStorm(t *testing.T) {
	s := testSpool(t, 100)
	cfg := Config{Enabled: true, Endpoint: "https://siem.example/ingest", AuthToken: "t"}
	clock := time.Date(2026, 12, 14, 12, 0, 0, 0, time.UTC)
	calls := 0
	f, err := NewForwarder(cfg, s, func(context.Context, [][]byte) error {
		calls++
		return &SendError{Kind: ErrCertExpired, Err: errors.New("certificate expired")}
	}, nil)
	if err != nil {
		t.Fatalf("NewForwarder: %v", err)
	}
	f.now = func() time.Time { return clock }
	f.jitter = func(d time.Duration) time.Duration { return d }
	mustAppend(t, s, `{"id":1}`)

	if _, err := f.TryForward(context.Background()); ErrorKindOf(err) != ErrCertExpired {
		t.Fatalf("error kind = %s, want %s", ErrorKindOf(err), ErrCertExpired)
	}
	if n, err := f.TryForward(context.Background()); err != nil || n != 0 {
		t.Fatalf("immediate retry = (%d, %v), want deferred", n, err)
	}
	if calls != 1 {
		t.Fatalf("terminal error retried %d times, want no storm", calls)
	}
}

func TestForwardWithoutBearerTokenDoesNotSend(t *testing.T) {
	s := testSpool(t, 100)
	cfg := Config{Enabled: true, Endpoint: "https://siem.example/ingest"}
	calls := 0
	f, err := NewForwarder(cfg, s, okSender(t, &calls), nil)
	if err != nil {
		t.Fatalf("NewForwarder: %v", err)
	}
	mustAppend(t, s, `{"id":1}`)
	_, err = f.TryForward(context.Background())
	if ErrorKindOf(err) != ErrConfigInvalid {
		t.Fatalf("empty bearer token must be config_invalid, got %v", err)
	}
	if calls != 0 {
		t.Fatalf("unauthenticated send attempted: sender called %d times", calls)
	}
	if left, _ := s.Len(); left != 1 {
		t.Fatalf("event must stay spooled, %d left", left)
	}
}

func TestForwardMTLSWithoutCertificateDoesNotFallBack(t *testing.T) {
	s := testSpool(t, 100)
	cfg := Config{Enabled: true, Endpoint: "https://siem.example/ingest", AuthMode: AuthModeMTLS, AuthToken: "t"}
	calls := 0
	f, err := NewForwarder(cfg, s, okSender(t, &calls), nil)
	if err != nil {
		t.Fatalf("NewForwarder: %v", err)
	}
	mustAppend(t, s, `{"id":1}`)
	if _, err := f.TryForward(context.Background()); ErrorKindOf(err) != ErrCertMissing {
		t.Fatalf("want cert_missing, got %v", err)
	}
	if calls != 0 {
		t.Fatal("mtls without certificate must not fall back to bearer")
	}
}

func TestForwardBlockedByGateAndDisabled(t *testing.T) {
	cfgOn := Config{Enabled: true, Endpoint: "https://siem.example/ingest", AuthToken: "t"}
	calls := 0
	sender := okSender(t, &calls)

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
	if _, err := NewForwarder(Config{Enabled: true}, nil, func(context.Context, [][]byte) error { return nil }, nil); err == nil {
		t.Fatal("nil spool must be rejected")
	}
	if _, err := NewForwarder(Config{Enabled: true}, s, nil, nil); err == nil {
		t.Fatal("nil sender must be rejected")
	}
}

func TestForwardRequiresEndpoint(t *testing.T) {
	s := testSpool(t, 100)
	f, err := NewForwarder(Config{Enabled: true}, s, func(context.Context, [][]byte) error { return nil }, nil)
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

func TestLoadHostConfig(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "siem-host.json")
	if err := os.WriteFile(path, []byte(`{"endpoint":"https://siem.example/ingest","authToken":"t","certFile":"pki/client.crt","keyFile":"pki/client.key","caFile":"pki/ca.pem"}`), 0o600); err != nil {
		t.Fatalf("write host config: %v", err)
	}
	got, err := LoadHostConfig(path)
	if err != nil {
		t.Fatalf("LoadHostConfig: %v", err)
	}
	if got.Endpoint != "https://siem.example/ingest" || got.AuthToken != "t" {
		t.Fatalf("endpoint/token = %q/%q, want the host-local values", got.Endpoint, got.AuthToken)
	}
	if got.CertFile != filepath.Join(dir, "pki", "client.crt") || got.KeyFile != filepath.Join(dir, "pki", "client.key") || got.CAFile != filepath.Join(dir, "pki", "ca.pem") {
		t.Fatalf("paths = %+v, want resolved against the config directory", got)
	}

	// Unknown fields (for example key material pasted into the file) are
	// rejected instead of silently ignored.
	if err := os.WriteFile(path, []byte(`{"certFile":"x","privateKey":"inline"}`), 0o600); err != nil {
		t.Fatalf("write host config: %v", err)
	}
	if _, err := LoadHostConfig(path); err == nil {
		t.Fatal("unknown host config fields must be rejected")
	}

	if zero, err := LoadHostConfig(filepath.Join(dir, "missing.json")); err != nil || (zero != HostConfig{}) {
		t.Fatalf("missing host config = (%+v, %v), want zero value and nil", zero, err)
	}
}
