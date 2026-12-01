// Package packs reads and verifies the signed Company Secrets tenant pack.
//
// A pack is the artifact an administrator ships to a tenant: a versioned JSON
// document holding the tenant's company rules, signed with Ed25519 over its
// exact bytes. The pack file never declares its own trust — the trust root is
// the file the administrator installs on the machine, and the signature state
// reported here is computed from a verified signature.
//
// The trust root for packs is a directory of public keys, one file per key,
// named by the key's fingerprint. Revocations live next to it. Both are read
// from disk; there is no second, compiled-in key ring for packs.
package packs

import (
	"crypto/ed25519"
	"crypto/sha256"
	"crypto/x509"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"privacyguardrail/native-messaging-host/rules"
)

const (
	// SchemaVersion is the pack schema version this package understands.
	SchemaVersion = 2

	// MaxRules is the maximum number of rules one pack may carry.
	MaxRules = 1000

	// MaxPackPatternLength is the pack-rule pattern cap in bytes. It is
	// deliberately stricter than rules.MaxPatternLength (2048), which governs
	// legacy/managed bundles; both contracts are documented in
	// docs/security/regex-safety.md.
	MaxPackPatternLength = 512

	// MaxNameLength is the maximum rule name length.
	MaxNameLength = 120

	// MaxPackBytes is the maximum size of a pack file on disk.
	MaxPackBytes = 4 << 20
)

// Failure codes. They are stable strings: the extension shows them, and the
// release notes refer to them.
const (
	CodeSignatureMissing = "PACK_SIGNATURE_MISSING"
	CodeSignatureInvalid = "PACK_SIGNATURE_INVALID"
	CodeKeyUnknown       = "PACK_KEY_UNKNOWN"
	CodeRevoked          = "PACK_REVOKED"
	CodeMalformed        = "PACK_MALFORMED"
	CodeUnsupported      = "PACK_UNSUPPORTED"
	// CodeUnsupportedFeature means the pack uses a field the contract reserves
	// but this build does not enforce. Rejecting it is fail-closed: applying
	// the rule while ignoring the field would silently do the wrong thing.
	CodeUnsupportedFeature = "PACK_FEATURE_UNSUPPORTED"
)

// SignatureState is how a pack's signature was established.
type SignatureState string

const (
	// StateVerified means the detached signature matched a trusted key and the
	// pack was not revoked.
	StateVerified SignatureState = "verified"
	// StateInvalid means a trusted key was found but the signature did not
	// verify over the pack bytes.
	StateInvalid SignatureState = "invalid"
	// StateUnknownKey means the pack named a key the trust root does not hold.
	StateUnknownKey SignatureState = "unknown"
	// StateRevoked means the key or the pack was revoked.
	StateRevoked SignatureState = "revoked"
	// StateUnsupported means the pack uses a schema version this build does
	// not understand.
	StateUnsupported SignatureState = "unsupported"
	// StateMalformed means the pack file could not be read or does not match
	// the pack contract.
	StateMalformed SignatureState = "malformed"
)

// RuleContext narrows a rule to the words that must accompany a match.
type RuleContext struct {
	Keywords []string `json:"keywords,omitempty"`
	Window   int      `json:"window,omitempty"`
}

// RuleExamples are the texts a rule is known to match and to miss. They are
// documentation for the rule author; they never take part in matching.
type RuleExamples struct {
	Positive []string `json:"positive,omitempty"`
	Negative []string `json:"negative,omitempty"`
}

// Rule is one tenant rule inside a pack. The matching fields mirror the
// shared rule contract; the metadata fields carry the authoring intent the
// extension shows and the severity a per-rule policy reads.
type Rule struct {
	ID                  string        `json:"id"`
	Name                string        `json:"name,omitempty"`
	Pattern             string        `json:"pattern"`
	EntityType          string        `json:"entityType"`
	DisplayLabel        string        `json:"displayLabel,omitempty"`
	ReplacementTemplate string        `json:"replacementTemplate,omitempty"`
	Priority            int           `json:"priority"`
	Enabled             bool          `json:"enabled"`
	Severity            string        `json:"severity,omitempty"`
	Description         string        `json:"description,omitempty"`
	Context             *RuleContext  `json:"context,omitempty"`
	Examples            *RuleExamples `json:"examples,omitempty"`
	Allowlist           []string      `json:"allowlist,omitempty"`
}

// Pack is the on-disk tenant pack.
type Pack struct {
	SchemaVersion       int    `json:"schemaVersion"`
	PackID              string `json:"packId"`
	PackVersion         string `json:"packVersion"`
	Publisher           string `json:"publisher"`
	TenantID            string `json:"tenantId,omitempty"`
	CreatedAt           string `json:"createdAt"`
	MinExtensionVersion string `json:"minExtensionVersion"`
	KeyID               string `json:"keyId"`
	Rules               []Rule `json:"rules"`
}

// Meta is the pack description without its rules. It travels to the extension
// so the popup can name the pack the tenant runs.
type Meta struct {
	PackID              string `json:"packId"`
	PackVersion         string `json:"packVersion"`
	Publisher           string `json:"publisher"`
	TenantID            string `json:"tenantId,omitempty"`
	CreatedAt           string `json:"createdAt"`
	MinExtensionVersion string `json:"minExtensionVersion"`
	KeyID               string `json:"keyId"`
}

// Loaded is the verified view of a pack on disk.
type Loaded struct {
	Meta           Meta
	Rules          []Rule
	Enabled        int
	Disabled       int
	SignatureState SignatureState
	SignatureKeyID string
	Signature      string
	// Hash identifies the pack by its bytes. It changes whenever the pack
	// changes, so a rollout is visible to the extension's cache.
	Hash string
}

// Revocations lists the keys and packs that must no longer be accepted.
// A missing file means nothing is revoked; a malformed file is an error, so
// the caller fails closed instead of silently accepting a revoked key.
type Revocations struct {
	KeyIDs  []string `json:"keyIds"`
	PackIDs []string `json:"packIds"`
}

var (
	packIDPattern  = regexp.MustCompile(`^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$`)
	versionPattern = regexp.MustCompile(`^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$`)
	keyIDPattern   = regexp.MustCompile(`^[0-9a-f]{32}$`)
)

// Error carries the stable failure code next to the message.
type Error struct {
	Code    string
	Message string
}

func (e *Error) Error() string { return e.Message }

func packErr(code, format string, args ...any) *Error {
	return &Error{Code: code, Message: fmt.Sprintf(format, args...)}
}

// CodeOf returns the failure code of an error, or the empty string when the
// error did not come from this package.
func CodeOf(err error) string {
	var packError *Error
	if errors.As(err, &packError) {
		return packError.Code
	}
	return ""
}

// TrustRootDir is the directory holding the trusted public keys.
//
// The file name of a key is its fingerprint, so the trust root cannot be
// renamed into confusion: a key only verifies a pack that names the same
// fingerprint.
func TrustRootDir() string {
	return filepath.Join(os.Getenv("ProgramData"), "PrivacyGuardrail", "trusted-keys")
}

// PacksDir is the directory holding the tenant packs.
func PacksDir() string {
	return filepath.Join(os.Getenv("ProgramData"), "PrivacyGuardrail", "packs")
}

// ActivePackPointerPath names the file that points at the pack in use. The
// pointer holds a pack file name, so a rollout changes one small file instead
// of moving packs around.
func ActivePackPointerPath() string {
	return filepath.Join(PacksDir(), "active.json")
}

// LoadTrustRoot reads every public key in the trust root directory.
//
// A key file must be a PEM SubjectPublicKeyInfo holding an Ed25519 key, and
// its fingerprint must match its file name. A key that does not match its
// name is rejected: renaming a key file must not make it verify a different
// pack.
func LoadTrustRoot(dir string) (map[string]ed25519.PublicKey, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return map[string]ed25519.PublicKey{}, nil
		}
		return nil, fmt.Errorf("trusted keys directory cannot be read: %w", err)
	}

	keys := make(map[string]ed25519.PublicKey)
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".pub") {
			continue
		}
		name := strings.TrimSuffix(entry.Name(), ".pub")
		if !keyIDPattern.MatchString(name) {
			return nil, fmt.Errorf("trusted key %q is not named by a 32 character fingerprint", entry.Name())
		}
		raw, err := os.ReadFile(filepath.Join(dir, entry.Name()))
		if err != nil {
			return nil, fmt.Errorf("trusted key %q cannot be read: %w", entry.Name(), err)
		}
		key, err := parseEd25519PublicKey(raw)
		if err != nil {
			return nil, fmt.Errorf("trusted key %q is not usable: %w", entry.Name(), err)
		}
		if fingerprint := rules.KeyID(key); fingerprint != name {
			return nil, fmt.Errorf("trusted key %q holds the key %s", entry.Name(), fingerprint)
		}
		keys[name] = key
	}
	return keys, nil
}

func parseEd25519PublicKey(raw []byte) (ed25519.PublicKey, error) {
	block, _ := pem.Decode(raw)
	if block == nil {
		return nil, errors.New("key is not PEM encoded")
	}
	parsed, err := x509.ParsePKIXPublicKey(block.Bytes)
	if err != nil {
		return nil, fmt.Errorf("key is not a valid SubjectPublicKeyInfo: %w", err)
	}
	key, ok := parsed.(ed25519.PublicKey)
	if !ok {
		return nil, errors.New("key is not an Ed25519 key")
	}
	return key, nil
}

// LoadRevocations reads the revocation list. A missing file means nothing is
// revoked. A malformed file is an error so the caller fails closed.
func LoadRevocations(dir string) (Revocations, error) {
	raw, err := os.ReadFile(filepath.Join(dir, "revoked.json"))
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return Revocations{}, nil
		}
		return Revocations{}, fmt.Errorf("revocation list cannot be read: %w", err)
	}
	var revocations Revocations
	if err := json.Unmarshal(raw, &revocations); err != nil {
		return Revocations{}, fmt.Errorf("revocation list is not valid JSON: %w", err)
	}
	return revocations, nil
}

// Contains reports whether a key or a pack is revoked.
func (r Revocations) Contains(keyID, packID string) bool {
	for _, revoked := range r.KeyIDs {
		if revoked == keyID {
			return true
		}
	}
	for _, revoked := range r.PackIDs {
		if revoked == packID {
			return true
		}
	}
	return false
}

// ResolveActivePack returns the path of the pack in use.
//
// The pointer file names a pack file inside the packs directory. Without a
// pointer there is no pack, which is not an error: the caller falls back to
// the legacy rules file.
func ResolveActivePack(packsDir string) (string, error) {
	raw, err := os.ReadFile(filepath.Join(packsDir, "active.json"))
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return "", nil
		}
		return "", fmt.Errorf("active pack pointer cannot be read: %w", err)
	}
	var pointer struct {
		Pack string `json:"pack"`
	}
	if err := json.Unmarshal(raw, &pointer); err != nil {
		return "", fmt.Errorf("active pack pointer is not valid JSON: %w", err)
	}
	if strings.TrimSpace(pointer.Pack) == "" {
		return "", nil
	}
	name := filepath.Base(pointer.Pack)
	if name != pointer.Pack {
		return "", fmt.Errorf("active pack pointer must name a file inside the packs directory")
	}
	return filepath.Join(packsDir, name), nil
}

// Load reads, verifies and validates a pack.
//
// The order is deliberate: revocation is checked before the signature, so a
// revoked key never gets the chance to be tried against the pack bytes.
func Load(packPath string, trustRoot map[string]ed25519.PublicKey, revocations Revocations) (Loaded, error) {
	info, err := os.Stat(packPath)
	if err != nil {
		return Loaded{}, packErr(CodeMalformed, "pack cannot be read: %v", err)
	}
	if info.Size() > MaxPackBytes {
		return Loaded{}, packErr(CodeMalformed, "pack is larger than %d bytes", MaxPackBytes)
	}

	raw, err := os.ReadFile(packPath)
	if err != nil {
		return Loaded{}, packErr(CodeMalformed, "pack cannot be read: %v", err)
	}

	var pack Pack
	if err := json.Unmarshal(raw, &pack); err != nil {
		return Loaded{}, packErr(CodeMalformed, "pack is not valid JSON: %v", err)
	}
	if pack.SchemaVersion != SchemaVersion {
		return Loaded{}, packErr(CodeUnsupported, "pack uses schema version %d, this build understands %d", pack.SchemaVersion, SchemaVersion)
	}
	if !packIDPattern.MatchString(pack.PackID) {
		return Loaded{}, packErr(CodeMalformed, "pack id %q is not a valid pack identifier", pack.PackID)
	}
	if !versionPattern.MatchString(pack.PackVersion) {
		return Loaded{}, packErr(CodeMalformed, "pack version %q is not a valid version", pack.PackVersion)
	}
	if !keyIDPattern.MatchString(pack.KeyID) {
		return Loaded{}, packErr(CodeMalformed, "pack key id %q is not a 32 character fingerprint", pack.KeyID)
	}
	if len(pack.Rules) > MaxRules {
		return Loaded{}, packErr(CodeMalformed, "pack carries %d rules, the limit is %d", len(pack.Rules), MaxRules)
	}

	if revocations.Contains(pack.KeyID, pack.PackID) {
		return Loaded{}, packErr(CodeRevoked, "pack %q or its key %q is revoked", pack.PackID, pack.KeyID)
	}

	signatureRaw, err := os.ReadFile(packPath + ".sig")
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return Loaded{}, packErr(CodeSignatureMissing, "pack has no detached signature")
		}
		return Loaded{}, packErr(CodeMalformed, "pack signature is unreadable: %v", err)
	}

	keyID, signature, err := rules.ParseSignature(signatureRaw)
	if err != nil {
		return Loaded{}, packErr(CodeSignatureInvalid, "pack signature cannot be parsed: %v", err)
	}
	if keyID == "" {
		return Loaded{}, packErr(CodeSignatureInvalid, "pack signature does not name the key it was made with")
	}
	if keyID != pack.KeyID {
		return Loaded{}, packErr(CodeSignatureInvalid, "pack signature names key %s but the pack names %s", keyID, pack.KeyID)
	}

	publicKey, ok := trustRoot[pack.KeyID]
	if !ok {
		return Loaded{}, packErr(CodeKeyUnknown, "no trusted key %s", pack.KeyID)
	}
	if !ed25519.Verify(publicKey, raw, signature) {
		return Loaded{}, packErr(CodeSignatureInvalid, "pack signature does not verify over the pack bytes")
	}

	enabled, disabled, err := validateRules(pack.Rules)
	if err != nil {
		return Loaded{}, err
	}

	return Loaded{
		Meta: Meta{
			PackID:              pack.PackID,
			PackVersion:         pack.PackVersion,
			Publisher:           pack.Publisher,
			TenantID:            pack.TenantID,
			CreatedAt:           pack.CreatedAt,
			MinExtensionVersion: pack.MinExtensionVersion,
			KeyID:               pack.KeyID,
		},
		Rules:          pack.Rules,
		Enabled:        enabled,
		Disabled:       disabled,
		SignatureState: StateVerified,
		SignatureKeyID: pack.KeyID,
		Hash:           hashBytes(raw),
	}, nil
}

// hashBytes returns the hex SHA-256 of the pack bytes.
func hashBytes(raw []byte) string {
	sum := sha256.Sum256(raw)
	return hex.EncodeToString(sum[:])
}

// validateRules checks the pack rules against the shared rule contract and
// the pack's own limits.
func validateRules(packRules []Rule) (int, int, error) {
	enabled := 0
	disabled := 0
	seenIDs := make(map[string]bool, len(packRules))
	for _, packRule := range packRules {
		if len(packRule.Pattern) > MaxPackPatternLength {
			return 0, 0, packErr(CodeMalformed, "rule %q has a pattern longer than %d bytes", packRule.ID, MaxPackPatternLength)
		}
		if packRule.Name == "" || len(packRule.Name) > MaxNameLength {
			return 0, 0, packErr(CodeMalformed, "rule %q name length is outside 1..%d", packRule.ID, MaxNameLength)
		}
		// The matching fields share their checks with the legacy bundle. A
		// hand-copied subset drifted once and served rules the extension then
		// dropped without a code, so validate through the same function.
		shared := rules.Rule{
			ID:                  packRule.ID,
			Pattern:             packRule.Pattern,
			EntityType:          packRule.EntityType,
			ReplacementTemplate: packRule.ReplacementTemplate,
			Priority:            packRule.Priority,
			Enabled:             packRule.Enabled,
			Description:         packRule.Description,
			Severity:            packRule.Severity,
		}
		if err := rules.ValidatePackRule(shared); err != nil {
			return 0, 0, packErr(CodeMalformed, "%s", err)
		}
		if seenIDs[packRule.ID] {
			return 0, 0, packErr(CodeMalformed, "rule %q is duplicated", packRule.ID)
		}
		seenIDs[packRule.ID] = true
		// context and allowlist are reserved in the pack schema, but this build
		// does not enforce either. Serving the rule anyway would anonymise what
		// the administrator excluded (allowlist) or fire outside the context.
		if packRule.Context != nil {
			return 0, 0, packErr(CodeUnsupportedFeature, "rule %q sets context, which this build does not enforce", packRule.ID)
		}
		if len(packRule.Allowlist) > 0 {
			return 0, 0, packErr(CodeUnsupportedFeature, "rule %q sets allowlist, which this build does not enforce", packRule.ID)
		}
		if packRule.Enabled {
			enabled++
		} else {
			disabled++
		}
	}
	return enabled, disabled, nil
}

// ToBundle converts the pack rules into the shared rule contract the host
// serves. The pack's metadata fields do not take part in matching, so only
// the matching fields travel.
func (l Loaded) ToBundle() rules.Bundle {
	bundle := rules.Bundle{SchemaVersion: SchemaVersion}
	for _, packRule := range l.Rules {
		bundle.Rules = append(bundle.Rules, rules.Rule{
			ID:                  packRule.ID,
			Pattern:             packRule.Pattern,
			EntityType:          packRule.EntityType,
			ReplacementTemplate: packRule.ReplacementTemplate,
			Priority:            packRule.Priority,
			Enabled:             packRule.Enabled,
			// A pack rule has no revision. Both the host and the extension
			// require at least 1, and a zero here made every pack unservable.
			Version:     1,
			Source:      "pack",
			Description: packRule.Description,
			Severity:    packRule.Severity,
		})
	}
	return bundle
}
