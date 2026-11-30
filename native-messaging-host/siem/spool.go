package siem

import (
	"bytes"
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
}

// OpenSpool opens (or creates) the spool file at path with a hard cap of
// maxEntries entries.
func OpenSpool(path string, maxEntries int) (*Spool, error) {
	if maxEntries < minSpoolEntries {
		return nil, errors.New("siem: spool cap below minimum")
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return nil, err
	}
	return &Spool{path: path, max: maxEntries}, nil
}

// Append adds one JSON event as a single line. Over-cap drops the oldest
// entries first and counts them.
func (s *Spool) Append(event []byte) error {
	line := bytes.TrimSpace(event)
	if len(line) == 0 {
		return errors.New("siem: empty event")
	}
	if bytes.ContainsAny(line, "\n\r") {
		return errors.New("siem: event must be a single JSONL line")
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	entries, err := s.load()
	if err != nil {
		return err
	}
	if len(entries) >= s.max {
		drop := len(entries) - s.max + 1
		entries = entries[drop:]
		s.dropped += uint64(drop)
	}
	entries = append(entries, line)

	var buf bytes.Buffer
	for _, e := range entries {
		buf.Write(e)
		buf.WriteByte('\n')
	}
	return os.WriteFile(s.path, buf.Bytes(), 0o600)
}

// Pending returns all spooled events in order.
func (s *Spool) Pending() ([][]byte, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.load()
}

// Len returns the number of spooled events.
func (s *Spool) Len() (int, error) {
	entries, err := s.Pending()
	return len(entries), err
}

// Dropped reports how many events the cap has discarded so far.
func (s *Spool) Dropped() uint64 {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.dropped
}

// TruncateFirst removes the first n events after they were acknowledged by
// the endpoint. Rewriting the file keeps the spool consistent across
// restarts; this is acceptable at the configured entry cap.
func (s *Spool) TruncateFirst(n int) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	entries, err := s.load()
	if err != nil {
		return err
	}
	if n > len(entries) {
		n = len(entries)
	}
	entries = entries[n:]

	var buf bytes.Buffer
	for _, e := range entries {
		buf.Write(e)
		buf.WriteByte('\n')
	}
	return os.WriteFile(s.path, buf.Bytes(), 0o600)
}

func (s *Spool) load() ([][]byte, error) {
	data, err := os.ReadFile(s.path)
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var entries [][]byte
	for _, line := range bytes.Split(data, []byte("\n")) {
		if len(line) > 0 {
			entries = append(entries, line)
		}
	}
	if n := len(entries); n > s.max {
		s.dropped += uint64(n - s.max)
		entries = entries[n-s.max:]
	}
	return entries, nil
}
