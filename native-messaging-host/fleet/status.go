// Package fleet defines the redacted fleet-status snapshot that the native
// host writes for MDM inventory.
package fleet

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"time"
)

const (
	// SchemaVersion is the current status-file schema.
	SchemaVersion = 1
	// MaxStatusBytes bounds the reported payload before parsing.
	MaxStatusBytes = 8 * 1024
)

var (
	versionPattern = regexp.MustCompile(`^[0-9A-Za-z][0-9A-Za-z._+-]{0,63}$`)
	hashPattern    = regexp.MustCompile(`^[0-9a-f]{0,64}$`)
	keyIDPattern   = regexp.MustCompile(`^[0-9a-f]{32}$`)
)

// Snapshot is the whitelisted, content-free fleet status.
type Snapshot struct {
	SchemaVersion             int     `json:"schemaVersion"`
	GeneratedAt               int64   `json:"generatedAt"`
	StoredAt                  int64   `json:"storedAt"`
	ExtensionVersion          string  `json:"extensionVersion"`
	HostVersion               *string `json:"hostVersion"`
	PolicySource              string  `json:"policySource"`
	PolicyHash                string  `json:"policyHash"`
	PolicyLockedFields        int     `json:"policyLockedFields"`
	PolicyErrors              int     `json:"policyErrors"`
	CompanyRulesEnabled       bool    `json:"companyRulesEnabled"`
	RulesSchemaVersion        *int    `json:"rulesSchemaVersion"`
	RulesCount                int     `json:"rulesCount"`
	RulesSkipped              int     `json:"rulesSkipped"`
	RulesKeyID                *string `json:"rulesKeyId"`
	SignatureValid            bool    `json:"signatureValid"`
	SignatureRequired         bool    `json:"signatureRequired"`
	LastRulesSyncAt           *int64  `json:"lastRulesSyncAt"`
	LastRulesSyncSuccess      *bool   `json:"lastRulesSyncSuccess"`
	LastRulesSyncSource       string  `json:"lastRulesSyncSource"`
	LastSuccessfulRulesSyncAt *int64  `json:"lastSuccessfulRulesSyncAt"`
	ProtectionEnabled         bool    `json:"protectionEnabled"`
	FailClosed                bool    `json:"failClosed"`
}

// Parse decodes and validates a reported snapshot. Unknown fields are ignored
// and never written back, so content cannot be smuggled into the file.
func Parse(data []byte) (Snapshot, error) {
	var snapshot Snapshot
	if len(data) > MaxStatusBytes {
		return snapshot, fmt.Errorf("status payload exceeds %d bytes", MaxStatusBytes)
	}
	if err := json.Unmarshal(data, &snapshot); err != nil {
		return snapshot, fmt.Errorf("parse status: %w", err)
	}
	if err := Validate(snapshot); err != nil {
		return snapshot, err
	}
	return snapshot, nil
}

// Validate enforces the whitelist and the value ranges.
func Validate(snapshot Snapshot) error {
	if snapshot.SchemaVersion != SchemaVersion {
		return fmt.Errorf("unsupported status schemaVersion %d", snapshot.SchemaVersion)
	}
	if snapshot.GeneratedAt <= 0 {
		return fmt.Errorf("generatedAt is invalid")
	}
	if snapshot.StoredAt < 0 {
		return fmt.Errorf("storedAt is invalid")
	}
	if !versionPattern.MatchString(snapshot.ExtensionVersion) {
		return fmt.Errorf("extensionVersion is invalid")
	}
	if snapshot.HostVersion != nil && !versionPattern.MatchString(*snapshot.HostVersion) {
		return fmt.Errorf("hostVersion is invalid")
	}
	if snapshot.PolicySource != "managed" && snapshot.PolicySource != "signed" && snapshot.PolicySource != "local" {
		return fmt.Errorf("policySource is invalid")
	}
	if !hashPattern.MatchString(snapshot.PolicyHash) {
		return fmt.Errorf("policyHash is invalid")
	}
	if snapshot.PolicyLockedFields < 0 || snapshot.PolicyLockedFields > 200 {
		return fmt.Errorf("policyLockedFields is invalid")
	}
	if snapshot.PolicyErrors < 0 || snapshot.PolicyErrors > 200 {
		return fmt.Errorf("policyErrors is invalid")
	}
	if snapshot.RulesSchemaVersion != nil && (*snapshot.RulesSchemaVersion < 1 || *snapshot.RulesSchemaVersion > 2) {
		return fmt.Errorf("rulesSchemaVersion is invalid")
	}
	if snapshot.RulesCount < 0 || snapshot.RulesCount > 5000 {
		return fmt.Errorf("rulesCount is invalid")
	}
	if snapshot.RulesSkipped < 0 || snapshot.RulesSkipped > 5000 {
		return fmt.Errorf("rulesSkipped is invalid")
	}
	if snapshot.RulesKeyID != nil && !keyIDPattern.MatchString(*snapshot.RulesKeyID) {
		return fmt.Errorf("rulesKeyId is invalid")
	}
	if snapshot.LastRulesSyncAt != nil && *snapshot.LastRulesSyncAt <= 0 {
		return fmt.Errorf("lastRulesSyncAt is invalid")
	}
	if snapshot.LastSuccessfulRulesSyncAt != nil && *snapshot.LastSuccessfulRulesSyncAt <= 0 {
		return fmt.Errorf("lastSuccessfulRulesSyncAt is invalid")
	}
	switch snapshot.LastRulesSyncSource {
	case "intune", "cache", "none":
	default:
		return fmt.Errorf("lastRulesSyncSource is invalid")
	}
	return nil
}

// DefaultPath is the per-user status file. It lives in the user's config
// directory so the host, which runs as the signed-in user, can write it.
func DefaultPath() (string, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", fmt.Errorf("resolve user config dir: %w", err)
	}
	return filepath.Join(dir, "PrivacyGuardrail", "status.json"), nil
}

// Write stores the snapshot atomically with a host write timestamp and returns
// the written form.
func Write(snapshot Snapshot, path string) (Snapshot, error) {
	return WriteAt(snapshot, path, time.Now())
}

// WriteAt is Write with an injectable clock for tests.
func WriteAt(snapshot Snapshot, path string, now time.Time) (Snapshot, error) {
	snapshot.StoredAt = now.UnixMilli()
	if err := Validate(snapshot); err != nil {
		return snapshot, err
	}

	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return snapshot, fmt.Errorf("create status dir: %w", err)
	}

	encoded, err := json.Marshal(snapshot)
	if err != nil {
		return snapshot, fmt.Errorf("encode status: %w", err)
	}
	encoded = append(encoded, '\n')

	temp, err := os.CreateTemp(dir, "status-*.tmp")
	if err != nil {
		return snapshot, fmt.Errorf("create status temp file: %w", err)
	}
	tempPath := temp.Name()
	defer func() {
		_ = os.Remove(tempPath)
	}()

	if err := temp.Chmod(0o600); err != nil {
		_ = temp.Close()
		return snapshot, fmt.Errorf("set status permissions: %w", err)
	}
	if _, err := temp.Write(encoded); err != nil {
		_ = temp.Close()
		return snapshot, fmt.Errorf("write status: %w", err)
	}
	if err := temp.Sync(); err != nil {
		_ = temp.Close()
		return snapshot, fmt.Errorf("sync status: %w", err)
	}
	if err := temp.Close(); err != nil {
		return snapshot, fmt.Errorf("close status: %w", err)
	}
	if err := os.Rename(tempPath, path); err != nil {
		return snapshot, fmt.Errorf("replace status: %w", err)
	}
	return snapshot, nil
}

// Read loads and validates a snapshot file.
func Read(path string) (Snapshot, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return Snapshot{}, fmt.Errorf("read status: %w", err)
	}
	return Parse(data)
}
