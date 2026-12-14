package siem

import (
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"testing"
	"time"
)

// The drop counter must survive a host restart: a cap loss that resets on
// every launch would be a silent loss (ADR 0021 §6, T48).
func TestSpoolDropCounterPersistsAcrossReopen(t *testing.T) {
	path := filepath.Join(t.TempDir(), "spool.jsonl")
	s, err := OpenSpool(path, 10)
	if err != nil {
		t.Fatalf("OpenSpool: %v", err)
	}
	for i := 0; i < 15; i++ {
		mustAppend(t, s, fmt.Sprintf(`{"id":%d}`, i))
	}
	if got := s.Dropped(); got != 5 {
		t.Fatalf("dropped = %d, want 5", got)
	}

	reopened, err := OpenSpool(path, 10)
	if err != nil {
		t.Fatalf("reopen: %v", err)
	}
	if got := reopened.Dropped(); got != 5 {
		t.Fatalf("dropped after restart = %d, want the persisted 5", got)
	}

	// A batch append that overflows continues the persisted total.
	if err := reopened.AppendBatch([][]byte{
		[]byte(`{"id":"a"}`), []byte(`{"id":"b"}`), []byte(`{"id":"c"}`),
	}); err != nil {
		t.Fatalf("AppendBatch: %v", err)
	}
	if got := reopened.Dropped(); got != 8 {
		t.Fatalf("dropped after overflow batch = %d, want 8", got)
	}

	// The read-only status path sees the persisted count and writes nothing.
	readOnly, err := OpenSpoolReadOnly(path, 10)
	if err != nil {
		t.Fatalf("OpenSpoolReadOnly: %v", err)
	}
	if got := readOnly.Dropped(); got != 8 {
		t.Fatalf("read-only dropped = %d, want 8", got)
	}
}

func TestStatusReportsPersistedDropCounter(t *testing.T) {
	path := filepath.Join(t.TempDir(), "spool.jsonl")
	s, err := OpenSpool(path, 10)
	if err != nil {
		t.Fatalf("OpenSpool: %v", err)
	}
	for i := 0; i < 12; i++ {
		mustAppend(t, s, fmt.Sprintf(`{"id":%d}`, i))
	}

	reopened, err := OpenSpool(path, 10)
	if err != nil {
		t.Fatalf("reopen: %v", err)
	}
	if status := StatusOf(DefaultConfig(), reopened, time.Now()); status.SpoolDropped != 2 {
		t.Fatalf("spoolDropped = %d, want the persisted 2", status.SpoolDropped)
	}
}

func TestSpoolDropStateFilePermissions(t *testing.T) {
	path := filepath.Join(t.TempDir(), "spool.jsonl")
	s, err := OpenSpool(path, 10)
	if err != nil {
		t.Fatalf("OpenSpool: %v", err)
	}
	for i := 0; i < 12; i++ {
		mustAppend(t, s, fmt.Sprintf(`{"id":%d}`, i))
	}
	info, err := os.Stat(dropStatePath(path))
	if err != nil {
		t.Fatalf("stat drop state: %v", err)
	}
	if runtime.GOOS == "windows" {
		t.Skip("POSIX permission bits are not reported on Windows")
	}
	if perm := info.Mode().Perm(); perm != 0o600 {
		t.Fatalf("drop state permissions = %o, want 600", perm)
	}
}

func TestOpenSpoolCreatesPrivateDirectory(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "siem")
	if _, err := OpenSpool(filepath.Join(dir, "spool.jsonl"), 10); err != nil {
		t.Fatalf("OpenSpool: %v", err)
	}
	info, err := os.Stat(dir)
	if err != nil {
		t.Fatalf("stat spool dir: %v", err)
	}
	if runtime.GOOS == "windows" {
		t.Skip("POSIX permission bits are not reported on Windows")
	}
	if perm := info.Mode().Perm(); perm != 0o700 {
		t.Fatalf("spool dir permissions = %o, want 700", perm)
	}
}
