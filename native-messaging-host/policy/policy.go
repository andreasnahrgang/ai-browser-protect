// Package policy defines the signed policy-bundle envelope verified by the
// native host.
package policy

import (
	"encoding/json"
	"fmt"
	"time"
)

const (
	// SchemaVersion is the current bundle schema.
	SchemaVersion = 1
	// MaxBundleBytes bounds the bundle before parsing.
	MaxBundleBytes = 512 * 1024
	// MaxPolicyBytes bounds the embedded policy object.
	MaxPolicyBytes = 256 * 1024
)

// Bundle is the signed policy envelope. Signature bytes live in a detached
// file, as with company rules.
type Bundle struct {
	SchemaVersion   int             `json:"schemaVersion"`
	PolicyVersion   int             `json:"policyVersion"`
	IssuedAt        int64           `json:"issuedAt"`
	ExpiresAt       int64           `json:"expiresAt"`
	RollbackCounter int64           `json:"rollbackCounter"`
	Policy          json.RawMessage `json:"policy"`
}

// Parse decodes and validates a bundle.
func Parse(data []byte) (Bundle, error) {
	var bundle Bundle
	if len(data) > MaxBundleBytes {
		return bundle, fmt.Errorf("policy bundle exceeds %d bytes", MaxBundleBytes)
	}
	if err := json.Unmarshal(data, &bundle); err != nil {
		return bundle, fmt.Errorf("parse policy bundle: %w", err)
	}
	if err := Validate(bundle, time.Now()); err != nil {
		return bundle, err
	}
	return bundle, nil
}

// Validate checks the envelope, the embedded policy object, and expiry.
func Validate(bundle Bundle, now time.Time) error {
	if bundle.SchemaVersion != SchemaVersion {
		return fmt.Errorf("unsupported policy bundle schemaVersion %d", bundle.SchemaVersion)
	}
	if bundle.PolicyVersion < 1 {
		return fmt.Errorf("policyVersion must be a positive integer")
	}
	if bundle.IssuedAt <= 0 {
		return fmt.Errorf("issuedAt must be a positive epoch timestamp")
	}
	if bundle.ExpiresAt <= bundle.IssuedAt {
		return fmt.Errorf("expiresAt must be after issuedAt")
	}
	if now.UnixMilli() > bundle.ExpiresAt {
		return fmt.Errorf("policy bundle is expired")
	}
	if bundle.RollbackCounter < 0 {
		return fmt.Errorf("rollbackCounter must be non-negative")
	}
	if len(bundle.Policy) == 0 {
		return fmt.Errorf("policy is missing")
	}
	if len(bundle.Policy) > MaxPolicyBytes {
		return fmt.Errorf("policy exceeds %d bytes", MaxPolicyBytes)
	}

	var policyObject map[string]json.RawMessage
	if err := json.Unmarshal(bundle.Policy, &policyObject); err != nil || policyObject == nil {
		return fmt.Errorf("policy must be a JSON object")
	}
	return nil
}

// ValidateRollback rejects a bundle whose counter is older than the last one
// the extension accepted.
func ValidateRollback(bundle Bundle, lastRollbackCounter *int64) error {
	if lastRollbackCounter == nil {
		return nil
	}
	if bundle.RollbackCounter < *lastRollbackCounter {
		return fmt.Errorf(
			"policy rollback rejected: bundle counter %d is below %d",
			bundle.RollbackCounter,
			*lastRollbackCounter,
		)
	}
	return nil
}
