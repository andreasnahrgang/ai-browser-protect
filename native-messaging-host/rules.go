package main

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"

	rules "privacyguardrail/native-messaging-host/rules"
)

const (
	maxRules         = rules.MaxRules
	maxPatternLength = rules.MaxPatternLength
)

// rulesPublicKeyBase64 is embedded at build time:
//
//	go build -ldflags "-X main.rulesPublicKeyBase64=<base64 ed25519 public key>"
//
// When empty the host runs in development mode and accepts unsigned rules.
var rulesPublicKeyBase64 = ""

// rulesPublicKeysBase64 is the comma-separated key ring used for rotation:
//
//	go build -ldflags "-X main.rulesPublicKeysBase64=<old>,<new>"
//
// Key IDs are derived from the public keys, so the build only carries keys.
var rulesPublicKeysBase64 = ""

// requireSignedBuild is set to "true" via -ldflags for production builds.
// When set, the host fails closed instead of accepting unsigned rules or
// policy bundles without an embedded verification key.
var requireSignedBuild = ""

func signingRequiredByBuild() bool {
	return strings.EqualFold(strings.TrimSpace(requireSignedBuild), "true")
}

// rulesFileOverride lets tests and the CLI point at a temporary file.
var rulesFileOverride = ""

// CompanySecretRule mirrors the extension's rule contract.
type CompanySecretRule = rules.Rule

type rulesFile = rules.Bundle

// LoadedRules is the validated view of the rules file.
type LoadedRules struct {
	SchemaVersion     int
	Rules             []CompanySecretRule
	RulesHash         string
	Signature         string
	SignatureKeyID    string
	SignatureValid    bool
	SignatureRequired bool
	Skipped           int
}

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

func configuredPublicKeys() (map[string]ed25519.PublicKey, bool, error) {
	rawKeys := make([]string, 0, 2)
	if strings.TrimSpace(rulesPublicKeyBase64) != "" {
		rawKeys = append(rawKeys, strings.TrimSpace(rulesPublicKeyBase64))
	}
	for _, raw := range strings.Split(rulesPublicKeysBase64, ",") {
		if trimmed := strings.TrimSpace(raw); trimmed != "" {
			rawKeys = append(rawKeys, trimmed)
		}
	}
	if len(rawKeys) == 0 {
		if signingRequiredByBuild() {
			return nil, true, errors.New("rules public key is required in signed builds")
		}
		return nil, false, nil
	}

	keys := make(map[string]ed25519.PublicKey, len(rawKeys))
	for _, raw := range rawKeys {
		decoded, err := base64.StdEncoding.DecodeString(raw)
		if err != nil {
			return nil, true, fmt.Errorf("rules public key is not valid base64: %w", err)
		}
		if len(decoded) != ed25519.PublicKeySize {
			return nil, true, fmt.Errorf("rules public key has %d bytes, expected %d", len(decoded), ed25519.PublicKeySize)
		}
		key := ed25519.PublicKey(decoded)
		keys[rules.KeyID(key)] = key
	}
	return keys, true, nil
}

func validateRule(rule CompanySecretRule) error {
	return rules.ValidateRule(rule)
}

func verifyDetachedSignature(
	data []byte,
	rawSignature []byte,
	publicKeys map[string]ed25519.PublicKey,
) (string, []byte, error) {
	keyID, signature, err := rules.ParseSignature(rawSignature)
	if err != nil {
		return "", nil, err
	}

	if keyID != "" {
		publicKey, ok := publicKeys[keyID]
		if !ok {
			return "", nil, fmt.Errorf("rules signature uses unknown key id %s", keyID)
		}
		if !ed25519.Verify(publicKey, data, signature) {
			return "", nil, errors.New("rules signature is invalid")
		}
		return keyID, signature, nil
	}

	// Legacy signatures carry no key ID. Any trusted key may verify them;
	// iterate in a stable order for a deterministic result.
	keyIDs := make([]string, 0, len(publicKeys))
	for id := range publicKeys {
		keyIDs = append(keyIDs, id)
	}
	sort.Strings(keyIDs)
	for _, id := range keyIDs {
		if ed25519.Verify(publicKeys[id], data, signature) {
			return id, signature, nil
		}
	}
	return "", nil, errors.New("rules signature is invalid")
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

	publicKeys, required, err := configuredPublicKeys()
	if err != nil {
		return loaded, err
	}
	loaded.SignatureRequired = required

	if required {
		rawSignature, err := os.ReadFile(signaturePath(path))
		if err != nil {
			return loaded, fmt.Errorf("signature required but missing: %w", err)
		}
		keyID, signature, err := verifyDetachedSignature(data, rawSignature, publicKeys)
		if err != nil {
			return loaded, err
		}
		loaded.SignatureKeyID = keyID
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

// rulesFailure maps loadRules failures to a wire-safe message: file I/O
// errors would leak the absolute rules path to the caller, so they collapse
// into one stable class; validation diagnoses stay raw and actionable.
func rulesFailure(err error) string {
	var pathErr *fs.PathError
	if errors.As(err, &pathErr) {
		return "rules file could not be read"
	}
	return err.Error()
}
