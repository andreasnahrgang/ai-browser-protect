package main

import (
	"crypto/ed25519"
	"crypto/x509"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"encoding/pem"
	"errors"
	"io"
	"log"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

type Request struct {
	Type string `json:"type"`
}

type Response struct {
	Success bool                `json:"success"`
	Rules   []CompanySecretRule `json:"rules,omitempty"`
	Pack    *PackMeta           `json:"pack,omitempty"`
	Status  *PackStatus         `json:"status,omitempty"`
	Code    string              `json:"code,omitempty"`
	Error   string              `json:"error,omitempty"`
}

// Structured error codes. The extension branches on these instead of parsing
// English messages, so a wording change cannot silently alter fail-closed
// behavior.
const (
	codePackMissing      = "PACK_MISSING"
	codePackMalformed    = "PACK_MALFORMED"
	codePackUnsupported  = "PACK_UNSUPPORTED"
	codeSignatureMissing = "PACK_SIGNATURE_MISSING"
	codeSignatureInvalid = "PACK_SIGNATURE_INVALID"
	codeKeyUnknown       = "PACK_KEY_UNKNOWN"
	codeKeyMalformed     = "PACK_KEY_MALFORMED"
	codePackRevoked      = "PACK_REVOKED"
	codeHostUnavailable  = "HOST_UNAVAILABLE"
	codeUnknownRequest   = "UNKNOWN_REQUEST"
)

// packError carries the structured code that travels with a load failure.
type packError struct {
	code    string
	message string
	cause   error
}

func (e *packError) Error() string { return e.message }
func (e *packError) Unwrap() error { return e.cause }

func packErr(code, message string) error { return &packError{code: code, message: message} }

func packErrFrom(code string, cause error) error {
	return &packError{code: code, message: cause.Error(), cause: cause}
}

func codeOf(err error) string {
	var typed *packError
	if errors.As(err, &typed) {
		return typed.code
	}
	return codePackMalformed
}

// PackStatus is the content-free health of the pack on disk. It names no
// matched text and carries no user identifier.
type PackStatus struct {
	Pack           *PackMeta `json:"pack,omitempty"`
	SignatureState string    `json:"signatureState"`
	RuleCount      int       `json:"ruleCount"`
	LastModified   string    `json:"lastModified,omitempty"`
	Code           string    `json:"code,omitempty"`
	Error          string    `json:"error,omitempty"`
}

// PackMeta is the identity and trust block the extension caches alongside the
// rules. `signatureState` is computed by the host from a verified detached
// signature; the pack file cannot declare its own trust.
type PackMeta struct {
	SchemaVersion       int    `json:"schemaVersion"`
	PackID              string `json:"packId"`
	PackVersion         string `json:"packVersion"`
	Publisher           string `json:"publisher"`
	TenantID            string `json:"tenantId,omitempty"`
	CreatedAt           string `json:"createdAt"`
	MinExtensionVersion string `json:"minExtensionVersion"`
	KeyID               string `json:"keyId"`
	SignatureState      string `json:"signatureState"`
}

type CompanySecretRule struct {
	ID                  string `json:"id"`
	Pattern             string `json:"pattern"`
	EntityType          string `json:"entityType"`
	ReplacementTemplate string `json:"replacementTemplate"`
	Priority            int    `json:"priority"`
	Enabled             bool   `json:"enabled"`
	Source              string `json:"source"`
	LastSynced          int64  `json:"lastSynced"`
	Version             int    `json:"version"`

	// Pack schema v2 metadata. The host forwards it untouched; the extension
	// owns display, context, allowlist, and replacement policy.
	Name         string        `json:"name,omitempty"`
	Description  string        `json:"description,omitempty"`
	DisplayLabel string        `json:"displayLabel,omitempty"`
	Severity     string        `json:"severity,omitempty"`
	Context      *RuleContext  `json:"context,omitempty"`
	Allowlist    []string      `json:"allowlist,omitempty"`
	Examples     *RuleExamples `json:"examples,omitempty"`
}

type RuleContext struct {
	Keywords []string `json:"keywords"`
	Window   int      `json:"window"`
}

type RuleExamples struct {
	Positive []string `json:"positive"`
	Negative []string `json:"negative"`
}

const (
	// maxMessageBytes bounds a single native-messaging request (1 MiB,
	// matching the length-prefix guard below).
	maxMessageBytes = 1024 * 1024
	// maxRulesFileBytes bounds the rules file read into memory (4 MiB).
	maxRulesFileBytes = 4 * 1024 * 1024
	// maxRules bounds how many rules are accepted from the tenant file.
	maxRules = 1000
)

// The installer stages a pack and runs `CompanySecretsHost.exe -verify <path>`
// before switching current.json. That keeps a tampered or unsigned upgrade
// from becoming active even if the pointer write would have succeeded.
func main() {
	log.SetOutput(os.Stderr)
	log.SetFlags(log.LstdFlags | log.Lshortfile)

	if len(os.Args) == 3 && os.Args[1] == "-verify" {
		if _, _, err := loadPackFrom(os.Args[2]); err != nil {
			log.Printf("Pack verification failed: %v", err)
			os.Exit(1)
		}
		os.Exit(0)
	}

	for {
		// Read 4-byte length prefix (little-endian)
		var length uint32
		if err := binary.Read(os.Stdin, binary.LittleEndian, &length); err != nil {
			return // EOF
		}

		if length > maxMessageBytes {
			log.Printf("Message too large: %d bytes", length)
			return
		}

		// Read message body. io.ReadFull loops until the buffer is full —
		// a plain os.Stdin.Read may return fewer bytes than requested (a
		// partial read), which used to feed a truncated body to the JSON
		// decoder and drop legitimate requests.
		body := make([]byte, length)
		if _, err := io.ReadFull(os.Stdin, body); err != nil {
			return
		}

		var req Request
		if err := json.Unmarshal(body, &req); err != nil {
			sendResponse(Response{Success: false, Error: "Invalid JSON"})
			continue
		}

		sendResponse(handleRequest(req))
	}
}

// handleRequest maps one decoded request to the response sent back to Chrome.
func handleRequest(req Request) Response {
	switch req.Type {
	case "GET_RULES":
		rules, pack, err := loadPack()
		if err != nil {
			return Response{Success: false, Code: codeOf(err), Error: err.Error()}
		}
		return Response{Success: true, Rules: rules, Pack: pack}

	case "GET_STATUS":
		return Response{Success: true, Status: loadStatus()}

	case "PING":
		return Response{Success: true}

	default:
		return Response{Success: false, Code: codeUnknownRequest, Error: "Unknown type"}
	}
}

// loadStatus reports the pack's health without returning any rule content.
func loadStatus() *PackStatus {
	status := &PackStatus{SignatureState: "unknown"}
	path, err := resolvePackPath()
	if err != nil {
		status.SignatureState = "invalid"
		status.Code = codeOf(err)
		status.Error = err.Error()
		return status
	}
	if info, statErr := os.Stat(path); statErr == nil {
		status.LastModified = info.ModTime().UTC().Format(time.RFC3339)
	}

	rules, pack, err := loadPackFrom(path)
	if err != nil {
		status.SignatureState = "invalid"
		status.Code = codeOf(err)
		status.Error = err.Error()
		return status
	}
	status.RuleCount = len(rules)
	status.Pack = pack
	status.SignatureState = pack.SignatureState
	return status
}

const (
	installDirectoryName = "PrivacyGuardrail"
	legacyRulesFileName  = "company-secrets.json"
	packsDirectoryName   = "packs"
	currentPackFileName  = "current.json"
)

// packIDPattern and packVersionPattern mirror the extension's pack contract.
// The pointer is administrator-writable, so it is validated before being
// joined into a path; otherwise a crafted id could escape the packs directory.
var (
	packIDPattern      = regexp.MustCompile(`^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$`)
	packVersionPattern = regexp.MustCompile(`^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$`)
	// keyIDPattern mirrors the schema. The key id is joined into a trusted-keys
	// path, so a pack must not be able to point that join outside the trust root.
	keyIDPattern = regexp.MustCompile(`^[A-Za-z0-9._-]{1,64}$`)
)

// packPointer is the atomic switch between installed pack versions. The
// installer writes this file last, so a failed upgrade leaves the previous
// version active.
type packPointer struct {
	PackID      string `json:"packId"`
	PackVersion string `json:"version"`
}

func installDirectory() string {
	return filepath.Join(os.Getenv("ProgramData"), installDirectoryName)
}

// legacyRulesFilePath is the pre-C6 flat layout. It remains the fallback when
// no pointer exists, so an upgrade from an older installer keeps working.
func legacyRulesFilePath() string {
	return filepath.Join(installDirectory(), legacyRulesFileName)
}

func packsDirectory() string {
	return filepath.Join(installDirectory(), packsDirectoryName)
}

func currentPackPointerPath() string {
	return filepath.Join(packsDirectory(), currentPackFileName)
}

// resolvePackPath returns the active pack file. A pointer is authoritative: if
// it exists but is unreadable, malformed, or points at a missing file, the
// host fails closed instead of silently serving a stale sibling.
func resolvePackPath() (string, error) {
	pointerBytes, err := os.ReadFile(currentPackPointerPath())
	if err != nil {
		if os.IsNotExist(err) {
			return legacyRulesFilePath(), nil
		}
		return "", packErr(codePackMalformed, "pack pointer is unreadable")
	}

	var pointer packPointer
	if err := json.Unmarshal(pointerBytes, &pointer); err != nil {
		return "", packErr(codePackMalformed, "pack pointer is malformed")
	}
	if !packIDPattern.MatchString(pointer.PackID) ||
		!packVersionPattern.MatchString(pointer.PackVersion) {
		return "", packErr(codePackMalformed, "pack pointer names an invalid pack")
	}

	path := filepath.Join(
		packsDirectory(),
		pointer.PackID,
		pointer.PackVersion,
		legacyRulesFileName,
	)
	info, err := os.Stat(path)
	if err != nil || info.IsDir() {
		return "", packErr(codePackMissing, "current pack file is missing")
	}
	return path, nil
}

func loadPack() ([]CompanySecretRule, *PackMeta, error) {
	path, err := resolvePackPath()
	if err != nil {
		return nil, nil, err
	}
	return loadPackFrom(path)
}

// loadRulesFrom is the rules-only seam used by the loader tests and by callers
// that do not need pack identity.
func loadRulesFrom(path string) ([]CompanySecretRule, error) {
	rules, _, err := loadPackFrom(path)
	return rules, err
}

// legacyPack is the identity reported for a file that predates schema v2. The
// extension treats it as readable but unsigned, never as verified policy.
var legacyPack = PackMeta{
	SchemaVersion:       1,
	PackID:              "legacy",
	PackVersion:         "0.0.0",
	Publisher:           "Legacy local rules",
	CreatedAt:           "1970-01-01T00:00:00Z",
	MinExtensionVersion: "0.0.0",
	SignatureState:      "unsigned-legacy",
}

// loadPackFrom reads and validates the tenant pack file at path.
//
// Two shapes are accepted: a schema v2 pack and the legacy `{ "rules": [...] }`
// file. Limits are enforced before rule decoding matters: the file-size cap is
// checked on the raw bytes, and the rule-count cap before any rule is used.
//
// Only the `enabled` flag is adjudicated here. Regex validity deliberately is
// NOT: Go's RE2 engine rejects constructs that the extension's authoritative
// Rust `regex` pipeline accepts (lookarounds, POSIX character classes, its own
// named-group syntax). Dropping a rule because RE2 cannot compile it would
// turn a dialect difference into a silent company-secret detection gap.
// The extension submits every enabled rule to the WASM pipeline and prunes the
// active set from that pipeline's accept/reject report — see the rule
// provenance contract in src/background/company-secrets/company-secrets-sync.ts.
func loadPackFrom(path string) ([]CompanySecretRule, *PackMeta, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, nil, packErrFrom(codePackMissing, err)
	}
	if len(data) > maxRulesFileBytes {
		return nil, nil, packErr(codePackMalformed, "company-secrets.json exceeds the size limit")
	}

	var payload struct {
		SchemaVersion       *int                `json:"schemaVersion"`
		PackID              string              `json:"packId"`
		PackVersion         string              `json:"packVersion"`
		Publisher           string              `json:"publisher"`
		TenantID            string              `json:"tenantId"`
		CreatedAt           string              `json:"createdAt"`
		MinExtensionVersion string              `json:"minExtensionVersion"`
		KeyID               string              `json:"keyId"`
		Rules               []CompanySecretRule `json:"rules"`
	}
	if err := json.Unmarshal(data, &payload); err != nil {
		return nil, nil, packErr(codePackMalformed, err.Error())
	}
	if len(payload.Rules) > maxRules {
		return nil, nil, packErr(codePackMalformed, "company-secrets.json declares too many rules")
	}

	if payload.SchemaVersion == nil {
		enabled := enabledRules(payload.Rules)
		return enabled, &legacyPack, nil
	}

	if *payload.SchemaVersion != 2 {
		return nil, nil, packErr(
			codePackUnsupported,
			"company-secrets.json declares an unsupported schema version",
		)
	}
	if payload.PackID == "" || payload.PackVersion == "" || payload.Publisher == "" ||
		payload.CreatedAt == "" || payload.MinExtensionVersion == "" || payload.KeyID == "" {
		return nil, nil, packErr(codePackMalformed, "company-secrets.json is missing required pack metadata")
	}
	if !packIDPattern.MatchString(payload.PackID) ||
		!packVersionPattern.MatchString(payload.PackVersion) ||
		!keyIDPattern.MatchString(payload.KeyID) {
		return nil, nil, packErr(codePackMalformed, "company-secrets.json has invalid pack metadata")
	}
	if len(payload.Rules) == 0 {
		return nil, nil, packErr(codePackMalformed, "company-secrets.json declares no rules")
	}

	revoked, err := loadRevocations()
	if err != nil {
		return nil, nil, err
	}
	if revoked.contains(payload.PackID) || revoked.contains(payload.KeyID) {
		return nil, nil, packErr(codePackRevoked, "company-secrets.json is revoked")
	}

	// The file never declares its own trust. `signatureState` is computed here
	// from a verified detached signature, so editing the JSON cannot claim
	// `verified`.
	signatureState, err := verifyPackSignature(path, data, payload.KeyID)
	if err != nil {
		return nil, nil, err
	}

	pack := &PackMeta{
		SchemaVersion:       2,
		PackID:              payload.PackID,
		PackVersion:         payload.PackVersion,
		Publisher:           payload.Publisher,
		TenantID:            payload.TenantID,
		CreatedAt:           payload.CreatedAt,
		MinExtensionVersion: payload.MinExtensionVersion,
		KeyID:               payload.KeyID,
		SignatureState:      signatureState,
	}
	return enabledRules(payload.Rules), pack, nil
}

func enabledRules(rules []CompanySecretRule) []CompanySecretRule {
	enabled := make([]CompanySecretRule, 0, len(rules))
	for _, r := range rules {
		if !r.Enabled {
			continue
		}
		enabled = append(enabled, r)
	}
	return enabled
}

// signaturePath is the sibling file that signs the exact pack bytes. Replacing
// the `.json` suffix mirrors the repository fixtures (`pack.json` + `pack.sig`).
func signaturePath(packPath string) string {
	extension := filepath.Ext(packPath)
	return strings.TrimSuffix(packPath, extension) + ".sig"
}

// trustedKeysDir is the administrator-owned trust root. The installer writes
// the default key here and preserves keys an administrator adds; an environment
// override keeps the host testable without a Windows profile.
func trustedKeysDir() string {
	if dir := os.Getenv("PRIVACY_GUARDRAIL_TRUSTED_KEYS"); dir != "" {
		return dir
	}
	return filepath.Join(os.Getenv("ProgramData"), "PrivacyGuardrail", "trusted-keys")
}

type revocations struct {
	KeyIDs  []string `json:"keyIds"`
	PackIDs []string `json:"packIds"`
}

func (r revocations) contains(value string) bool {
	for _, candidate := range r.KeyIDs {
		if candidate == value {
			return true
		}
	}
	for _, candidate := range r.PackIDs {
		if candidate == value {
			return true
		}
	}
	return false
}

// loadRevocations reads the optional local revocation list. A missing file is
// valid and means nothing is revoked. A malformed file fails closed: ignoring
// it would let a local edit silently un-revoke a pack.
func loadRevocations() (revocations, error) {
	data, err := os.ReadFile(filepath.Join(trustedKeysDir(), "revoked.json"))
	if err != nil {
		if os.IsNotExist(err) {
			return revocations{}, nil
		}
		return revocations{}, packErr(codePackMalformed, "revocation list is unreadable")
	}
	var list revocations
	if err := json.Unmarshal(data, &list); err != nil {
		return revocations{}, packErr(codePackMalformed, "revocation list is malformed")
	}
	return list, nil
}

// verifyPackSignature checks a detached Ed25519 signature over the exact pack
// bytes against `trusted-keys/<keyId>.pub`. Every failure is distinct and
// fail-closed; an unknown key never falls back to "trust anyway".
func verifyPackSignature(packPath string, packBytes []byte, keyID string) (string, error) {
	signature, err := os.ReadFile(signaturePath(packPath))
	if err != nil {
		if os.IsNotExist(err) {
			return "", packErr(codeSignatureMissing, "pack has no detached signature")
		}
		return "", packErr(codePackMalformed, "pack signature is unreadable")
	}
	decoded, err := base64.StdEncoding.DecodeString(strings.TrimSpace(string(signature)))
	if err != nil || len(decoded) != ed25519.SignatureSize {
		return "", packErr(codeSignatureInvalid, "pack signature is not a valid Ed25519 value")
	}

	publicKeyPEM, err := os.ReadFile(filepath.Join(trustedKeysDir(), keyID+".pub"))
	if err != nil {
		if os.IsNotExist(err) {
			return "", packErr(codeKeyUnknown, "pack keyId has no trusted public key")
		}
		return "", packErr(codeKeyMalformed, "trusted public key is unreadable")
	}
	block, _ := pem.Decode(publicKeyPEM)
	if block == nil {
		return "", packErr(codeKeyMalformed, "trusted public key is not PEM")
	}
	parsed, err := x509.ParsePKIXPublicKey(block.Bytes)
	if err != nil {
		return "", packErr(codeKeyMalformed, "trusted public key is not PKIX")
	}
	publicKey, ok := parsed.(ed25519.PublicKey)
	if !ok {
		return "", packErr(codeKeyMalformed, "trusted public key is not Ed25519")
	}
	if !ed25519.Verify(publicKey, packBytes, decoded) {
		return "", packErr(codeSignatureInvalid, "pack signature does not match the bytes on disk")
	}
	return "verified", nil
}

// writeResponse frames resp as a 4-byte little-endian length prefix followed
// by JSON, matching Chrome's native-messaging framing. Framing errors are
// returned rather than ignored: a dropped response leaves the extension
// waiting on a message channel that will never deliver.
func writeResponse(w io.Writer, resp Response) error {
	data, err := json.Marshal(resp)
	if err != nil {
		return err
	}

	var prefix [4]byte
	binary.LittleEndian.PutUint32(prefix[:], uint32(len(data)))
	if _, err := w.Write(prefix[:]); err != nil {
		return err
	}
	_, err = w.Write(data)
	return err
}

func sendResponse(resp Response) {
	if err := writeResponse(os.Stdout, resp); err != nil {
		log.Printf("Failed to write response: %v", err)
	}
}
