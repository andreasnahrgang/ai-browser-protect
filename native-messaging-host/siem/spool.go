package siem

import (
	"bytes"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"sync"
)

// Spool is an append-only JSONL file that survives restarts. When the cap is
// reached, the oldest entries are dropped first; the drop count is reported
// so the loss stays visible instead of silent.
type Spool struct {
	path    string
	max     int
	mu      sync.Mutex
	dropped uint64
	corrupt uint64
}

// OpenSpool opens (or creates) the spool file at path with a hard cap of
// maxEntries entries.
func OpenSpool(path string, maxEntries int) (*Spool, error) {
	if maxEntries < minSpoolEntries {
		return nil, errors.New("siem: spool cap below minimum")
	}
	// 0700 on POSIX; on Windows the per-user cache directory already carries
	// owner + SYSTEM + Administrators and no Users entry (ADR 0021 §6/E6).
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return nil, err
	}
	return &Spool{path: path, max: maxEntries, dropped: readDropCount(dropStatePath(path))}, nil
}

// OpenSpoolReadOnly opens the spool for reading only: status must not create
// the directory or the file (ADR 0021 §8 is strictly read-only). The persisted
// drop counter is read, never written.
func OpenSpoolReadOnly(path string, maxEntries int) (*Spool, error) {
	if maxEntries < minSpoolEntries {
		return nil, errors.New("siem: spool cap below minimum")
	}
	return &Spool{path: path, max: maxEntries, dropped: readDropCount(dropStatePath(path))}, nil
}

// Path returns the spool file location (the retry and drop state live next to
// it, so they share the spool directory's ACL).
func (s *Spool) Path() string { return s.path }

// dropState is the persisted cap-drop counter (ADR 0021 §6, T48). It is a
// separate tiny file so a spool rewrite can never reset it.
type dropState struct {
	Dropped uint64 `json:"dropped"`
}

func dropStatePath(spoolPath string) string { return spoolPath + ".drops" }

// readDropCount loads the counter. Missing or unreadable state means zero: the
// next drop rewrites the correct value.
func readDropCount(path string) uint64 {
	data, err := os.ReadFile(path)
	if err != nil {
		return 0
	}
	var state dropState
	if json.Unmarshal(data, &state) != nil {
		return 0
	}
	return state.Dropped
}

// Append adds one JSON event as a single line.
func (s *Spool) Append(event []byte) error {
	return s.AppendBatch([][]byte{event})
}

// AppendBatch writes the whole batch in one durable step. Either every line
// is written or none: a half-applied batch would make the extension advance
// its cursor over events that never reached the spool.
func (s *Spool) AppendBatch(events [][]byte) error {
	if len(events) == 0 {
		return errors.New("siem: empty event")
	}
	lines := make([][]byte, 0, len(events))
	for _, event := range events {
		line, err := normalizeEvent(event)
		if err != nil {
			return err
		}
		lines = append(lines, line)
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	entries, corrupt, err := s.loadLocked()
	if err != nil {
		return err
	}
	s.corrupt += uint64(corrupt)
	combined := append(entries, lines...)
	if len(combined) > s.max {
		drop := len(combined) - s.max
		combined = combined[drop:]
		if err := s.recordDroppedLocked(drop); err != nil {
			return err
		}
		return s.rewriteLocked(combined)
	}
	if corrupt > 0 {
		// Isolated garbage is dropped while we are already rewriting.
		return s.rewriteLocked(combined)
	}
	return s.appendLocked(lines)
}

// Pending returns all spooled events in order. Malformed lines (for example
// a torn write after a crash) are isolated instead of poisoning the spool.
func (s *Spool) Pending() ([][]byte, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	entries, corrupt, err := s.loadLocked()
	s.corrupt += uint64(corrupt)
	return entries, err
}

// Len returns the number of spooled events.
func (s *Spool) Len() (int, error) {
	entries, err := s.Pending()
	return len(entries), err
}

// Dropped reports how many events the cap has discarded. The count is
// persisted, so a restart cannot hide a cap loss (ADR 0021 §6, T48).
func (s *Spool) Dropped() uint64 {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.dropped
}

// recordDroppedLocked persists the new count before the spool is rewritten: a
// counter that lags the drop would be a silent loss. If the rewrite then fails,
// the count over-reports, which is visible and safer than an uncounted drop.
func (s *Spool) recordDroppedLocked(drop int) error {
	next := s.dropped + uint64(drop)
	data, err := json.Marshal(dropState{Dropped: next})
	if err != nil {
		return err
	}
	if err := writeFileAtomic(dropStatePath(s.path), data); err != nil {
		return err
	}
	s.dropped = next
	return nil
}

// Corrupt reports how many malformed lines were isolated since OpenSpool.
func (s *Spool) Corrupt() uint64 {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.corrupt
}

// TruncateFirst removes the first n events after they were acknowledged by
// the endpoint. The rewrite is atomic, so a crash keeps the old spool.
func (s *Spool) TruncateFirst(n int) error {
	if n <= 0 {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()

	entries, corrupt, err := s.loadLocked()
	if err != nil {
		return err
	}
	s.corrupt += uint64(corrupt)
	if n > len(entries) {
		n = len(entries)
	}
	return s.rewriteLocked(entries[n:])
}

func normalizeEvent(event []byte) ([]byte, error) {
	line := bytes.TrimSpace(event)
	if len(line) == 0 {
		return nil, errors.New("siem: empty event")
	}
	if bytes.ContainsAny(line, "\n\r") {
		return nil, errors.New("siem: event must be a single JSONL line")
	}
	if !json.Valid(line) {
		return nil, errors.New("siem: event is not valid JSON")
	}
	return line, nil
}

func (s *Spool) appendLocked(lines [][]byte) error {
	f, err := os.OpenFile(s.path, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o600)
	if err != nil {
		return err
	}
	defer f.Close()
	if err := f.Chmod(0o600); err != nil {
		return err
	}
	var buf bytes.Buffer
	for _, line := range lines {
		buf.Write(line)
		buf.WriteByte('\n')
	}
	if _, err := f.Write(buf.Bytes()); err != nil {
		return err
	}
	return f.Sync()
}

func (s *Spool) rewriteLocked(entries [][]byte) error {
	var buf bytes.Buffer
	for _, entry := range entries {
		buf.Write(entry)
		buf.WriteByte('\n')
	}
	return writeFileAtomic(s.path, buf.Bytes())
}

func (s *Spool) loadLocked() ([][]byte, int, error) {
	data, err := os.ReadFile(s.path)
	if errors.Is(err, os.ErrNotExist) {
		return nil, 0, nil
	}
	if err != nil {
		return nil, 0, err
	}
	var entries [][]byte
	corrupt := 0
	for _, line := range bytes.Split(data, []byte("\n")) {
		line = bytes.TrimSpace(line)
		if len(line) == 0 {
			continue
		}
		if !json.Valid(line) {
			corrupt++
			continue
		}
		entries = append(entries, line)
	}
	return entries, corrupt, nil
}

// writeFileAtomic writes data to a temp file in the target directory, fsyncs
// it, renames it over path and fsyncs the directory. A crash leaves either the
// old or the new file, never a truncated one (ADR 0021 §6).
func writeFileAtomic(path string, data []byte) error {
	dir := filepath.Dir(path)
	tmp, err := os.CreateTemp(dir, "."+filepath.Base(path)+".tmp-*")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()
	defer os.Remove(tmpName) // no-op once the rename succeeded
	if err := tmp.Chmod(0o600); err != nil {
		tmp.Close()
		return err
	}
	if _, err := tmp.Write(data); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	if err := os.Rename(tmpName, path); err != nil {
		return err
	}
	// Directory fsync is not supported on every platform (Windows); the
	// rename itself is atomic there.
	if d, err := os.Open(dir); err == nil {
		_ = d.Sync()
		_ = d.Close()
	}
	return nil
}
