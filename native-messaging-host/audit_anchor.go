package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
)

const (
	// auditAnchorVersion is the checkpoint schema the extension sends.
	auditAnchorVersion = 1
	// maxAuditAnchorBytes bounds the accepted anchor before parsing.
	maxAuditAnchorBytes = 4 * 1024
)

// auditAnchorPathOverride lets tests redirect the anchor file. Empty means the
// per-user default.
var auditAnchorPathOverride = ""

var (
	auditAnchorHashPattern  = regexp.MustCompile(`^[0-9a-f]{64}$`)
	auditAnchorKeyIDPattern = regexp.MustCompile(`^[0-9a-f]{16}$`)
)

// auditAnchor is the extension checkpoint as the host persists it: the chain
// head only, never events. Re-marshaling the parsed struct keeps unknown fields
// from being written back, so no audit content can be smuggled into the file.
type auditAnchor struct {
	Version       int    `json:"version"`
	Count         int    `json:"count"`
	FirstSequence int    `json:"firstSequence"`
	FirstPrevHash string `json:"firstPrevHash"`
	HeadHash      string `json:"headHash"`
	UpdatedAt     int64  `json:"updatedAt"`
	KeyID         string `json:"keyId"`
	Hmac          string `json:"hmac"`
}

// resolveAuditAnchorPath is the per-user anchor file, next to the fleet status
// file. The host runs as the signed-in user, so the per-user config directory
// is writable on every platform the host ships for.
func resolveAuditAnchorPath() (string, error) {
	if auditAnchorPathOverride != "" {
		return auditAnchorPathOverride, nil
	}
	if fromEnv := os.Getenv("PG_AUDIT_ANCHOR_PATH"); fromEnv != "" {
		return fromEnv, nil
	}
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", fmt.Errorf("resolve user config dir: %w", err)
	}
	return filepath.Join(dir, "PrivacyGuardrail", "audit-anchor.json"), nil
}

// parseAuditAnchor validates the shape the extension sends. Only the fields
// needed to compare the head are required; the rest is carried for the offline
// verifier.
func parseAuditAnchor(data []byte) (auditAnchor, error) {
	var anchor auditAnchor
	if len(data) == 0 {
		return anchor, fmt.Errorf("audit anchor is empty")
	}
	if len(data) > maxAuditAnchorBytes {
		return anchor, fmt.Errorf("audit anchor exceeds %d bytes", maxAuditAnchorBytes)
	}
	if err := json.Unmarshal(data, &anchor); err != nil {
		return anchor, fmt.Errorf("parse audit anchor: %w", err)
	}
	if anchor.Version != auditAnchorVersion {
		return anchor, fmt.Errorf("unsupported audit anchor version %d", anchor.Version)
	}
	if anchor.Count < 0 || anchor.Count > 1_000_000_000 {
		return anchor, fmt.Errorf("audit anchor count is invalid")
	}
	if !auditAnchorHashPattern.MatchString(anchor.HeadHash) {
		return anchor, fmt.Errorf("audit anchor headHash is invalid")
	}
	if !auditAnchorKeyIDPattern.MatchString(anchor.KeyID) {
		return anchor, fmt.Errorf("audit anchor keyId is invalid")
	}
	if anchor.UpdatedAt <= 0 {
		return anchor, fmt.Errorf("audit anchor updatedAt is invalid")
	}
	if !auditAnchorHashPattern.MatchString(anchor.Hmac) {
		return anchor, fmt.Errorf("audit anchor hmac is invalid")
	}
	return anchor, nil
}

// writeAuditAnchor replaces the anchor atomically: temp file in the same
// directory, 0600, fsync, rename. A torn write must not look like tampering.
func writeAuditAnchor(path string, anchor auditAnchor) error {
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return fmt.Errorf("create audit anchor dir: %w", err)
	}

	encoded, err := json.Marshal(anchor)
	if err != nil {
		return fmt.Errorf("encode audit anchor: %w", err)
	}
	encoded = append(encoded, '\n')

	temp, err := os.CreateTemp(dir, "audit-anchor-*.tmp")
	if err != nil {
		return fmt.Errorf("create audit anchor temp file: %w", err)
	}
	tempPath := temp.Name()
	defer func() {
		_ = os.Remove(tempPath)
	}()

	if err := temp.Chmod(0o600); err != nil {
		_ = temp.Close()
		return fmt.Errorf("set audit anchor permissions: %w", err)
	}
	if _, err := temp.Write(encoded); err != nil {
		_ = temp.Close()
		return fmt.Errorf("write audit anchor: %w", err)
	}
	if err := temp.Sync(); err != nil {
		_ = temp.Close()
		return fmt.Errorf("sync audit anchor: %w", err)
	}
	if err := temp.Close(); err != nil {
		return fmt.Errorf("close audit anchor: %w", err)
	}
	if err := os.Rename(tempPath, path); err != nil {
		return fmt.Errorf("replace audit anchor: %w", err)
	}
	return nil
}

// readAuditAnchor loads and validates the stored anchor. A missing file is
// reported as os.ErrNotExist so the caller can answer "no anchor yet".
func readAuditAnchor(path string) (auditAnchor, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return auditAnchor{}, err
	}
	return parseAuditAnchor(data)
}
