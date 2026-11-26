package main

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

const (
	maxRules          = 5000
	maxPatternLength  = 2048
	maxTemplateLength = 256
	maxIDLength       = 64
)

// rulesPublicKeyBase64 is embedded at build time:
//
//	go build -ldflags "-X main.rulesPublicKeyBase64=<base64 ed25519 public key>"
//
// When empty the host runs in development mode and accepts unsigned rules.
var rulesPublicKeyBase64 = ""

// rulesFileOverride lets tests and the CLI point at a temporary file.
var rulesFileOverride = ""

// CompanySecretRule mirrors the extension's rule contract.
type CompanySecretRule struct {
	ID                  string   `json:"id"`
	Pattern             string   `json:"pattern"`
	EntityType          string   `json:"entityType"`
	ReplacementTemplate string   `json:"replacementTemplate"`
	Priority            int      `json:"priority"`
	Enabled             bool     `json:"enabled"`
	Source              string   `json:"source"`
	LastSynced          int64    `json:"lastSynced,omitempty"`
	Version             int      `json:"version"`
	Description         string   `json:"description,omitempty"`
	Tags                []string `json:"tags,omitempty"`
}

type rulesFile struct {
	SchemaVersion int                 `json:"schemaVersion,omitempty"`
	Rules         []CompanySecretRule `json:"rules"`
}

// LoadedRules is the validated view of the rules file.
type LoadedRules struct {
	SchemaVersion     int
	Rules             []CompanySecretRule
	RulesHash         string
	Signature         string
	SignatureValid    bool
	SignatureRequired bool
	Skipped           int
}

var (
	uuidPattern = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)
	entityTypes = map[string]bool{"PROJECT_CODE": true, "TICKET_ID": true, "INTERNAL_REF": true, "CUSTOM_SECRET": true}
)

func resolveRulesPath() string {
	if rulesFileOverride != "" {
		return rulesFileOverride
	}
	if fromEnv := os.Getenv("PG_RULES_PATH"); fromEnv != "" {
		return fromEnv
	}
	return filepath.Join(os.Getenv("ProgramData"), "PrivacyGuardrail", "company-secrets.json")
}

func signaturePath(rulesPath string) string {
	return rulesPath + ".sig"
}

func configuredPublicKey() (ed25519.PublicKey, bool, error) {
	raw := strings.TrimSpace(rulesPublicKeyBase64)
	if raw == "" {
		return nil, false, nil
	}
	decoded, err := base64.StdEncoding.DecodeString(raw)
	if err != nil {
		return nil, true, fmt.Errorf("rules public key is not valid base64: %w", err)
	}
	if len(decoded) != ed25519.PublicKeySize {
		return nil, true, fmt.Errorf("rules public key has %d bytes, expected %d", len(decoded), ed25519.PublicKeySize)
	}
	return ed25519.PublicKey(decoded), true, nil
}

func decodeSignature(raw []byte) ([]byte, error) {
	trimmed := strings.TrimSpace(string(raw))
	if trimmed == "" {
		return nil, errors.New("signature file is empty")
	}
	decoded, err := base64.StdEncoding.DecodeString(trimmed)
	if err != nil {
		return nil, fmt.Errorf("signature is not valid base64: %w", err)
	}
	if len(decoded) != ed25519.SignatureSize {
		return nil, fmt.Errorf("signature has %d bytes, expected %d", len(decoded), ed25519.SignatureSize)
	}
	return decoded, nil
}

func validateRule(rule CompanySecretRule) error {
	if rule.ID == "" || len(rule.ID) > maxIDLength || !uuidPattern.MatchString(rule.ID) {
		return fmt.Errorf("rule id %q is not a UUID", rule.ID)
	}
	if rule.Pattern == "" || len(rule.Pattern) > maxPatternLength {
		return fmt.Errorf("rule %s pattern length is outside 1..%d", rule.ID, maxPatternLength)
	}
	if _, err := regexp.Compile(rule.Pattern); err != nil {
		return fmt.Errorf("rule %s pattern is not a valid regex: %w", rule.ID, err)
	}
	if !entityTypes[rule.EntityType] {
		return fmt.Errorf("rule %s has unsupported entityType %q", rule.ID, rule.EntityType)
	}
	if rule.ReplacementTemplate == "" || len(rule.ReplacementTemplate) > maxTemplateLength {
		return fmt.Errorf("rule %s replacementTemplate length is outside 1..%d", rule.ID, maxTemplateLength)
	}
	if rule.Priority < 100 || rule.Priority > 200 {
		return fmt.Errorf("rule %s priority %d is outside 100..200", rule.ID, rule.Priority)
	}
	if rule.Source != "intune" {
		return fmt.Errorf("rule %s source %q is not intune", rule.ID, rule.Source)
	}
	if rule.Version < 1 {
		return fmt.Errorf("rule %s version must be at least 1", rule.ID)
	}
	if len(rule.Description) > 500 {
		return fmt.Errorf("rule %s description exceeds 500 characters", rule.ID)
	}
	if len(rule.Tags) > 20 {
		return fmt.Errorf("rule %s has more than 20 tags", rule.ID)
	}
	for _, tag := range rule.Tags {
		if len(tag) > 64 {
			return fmt.Errorf("rule %s tag exceeds 64 characters", rule.ID)
		}
	}
	return nil
}

// loadRules reads, validates, and (when a key is embedded) verifies the rules
// file. A tampered file or signature is rejected as a whole.
func loadRules(path string) (LoadedRules, error) {
	loaded := LoadedRules{}

	data, err := os.ReadFile(path)
	if err != nil {
		return loaded, fmt.Errorf("read rules: %w", err)
	}
	sum := sha256.Sum256(data)
	loaded.RulesHash = hex.EncodeToString(sum[:])

	var payload rulesFile
	if err := json.Unmarshal(data, &payload); err != nil {
		return loaded, fmt.Errorf("parse rules: %w", err)
	}
	if len(payload.Rules) > maxRules {
		return loaded, fmt.Errorf("rules file contains %d rules, limit is %d", len(payload.Rules), maxRules)
	}
	switch payload.SchemaVersion {
	case 0, 1:
		// v1 had no schema marker; migrate it to the current schema.
		loaded.SchemaVersion = 2
	case 2:
		loaded.SchemaVersion = 2
	default:
		return loaded, fmt.Errorf("unsupported company rule schemaVersion %d", payload.SchemaVersion)
	}

	publicKey, required, err := configuredPublicKey()
	if err != nil {
		return loaded, err
	}
	loaded.SignatureRequired = required

	if required {
		rawSignature, err := os.ReadFile(signaturePath(path))
		if err != nil {
			return loaded, fmt.Errorf("signature required but missing: %w", err)
		}
		signature, err := decodeSignature(rawSignature)
		if err != nil {
			return loaded, err
		}
		if !ed25519.Verify(publicKey, data, signature) {
			return loaded, errors.New("rules signature is invalid")
		}
		loaded.SignatureValid = true
		loaded.Signature = base64.StdEncoding.EncodeToString(signature)
	}

	for _, rule := range payload.Rules {
		if !rule.Enabled {
			loaded.Skipped++
			continue
		}
		if err := validateRule(rule); err != nil {
			loaded.Skipped++
			continue
		}
		loaded.Rules = append(loaded.Rules, rule)
	}

	return loaded, nil
}
