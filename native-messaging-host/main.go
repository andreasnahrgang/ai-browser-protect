package main

import (
	"encoding/binary"
	"encoding/json"
	"errors"
	"io"
	"log"
	"os"
	"path/filepath"
)

type Request struct {
	Type string `json:"type"`
}

type Response struct {
	Success bool                `json:"success"`
	Rules   []CompanySecretRule `json:"rules,omitempty"`
	Pack    *PackMeta           `json:"pack,omitempty"`
	Error   string              `json:"error,omitempty"`
}

// PackMeta is the identity and trust block the extension caches alongside the
// rules. The host reports what the file declares; signature verification is
// the extension's job, so `signatureState` starts as `unknown` unless the file
// carries a state the host can repeat.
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

func main() {
	log.SetOutput(os.Stderr)
	log.SetFlags(log.LstdFlags | log.Lshortfile)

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
			return Response{Success: false, Error: err.Error()}
		}
		return Response{Success: true, Rules: rules, Pack: pack}

	case "PING":
		return Response{Success: true}

	default:
		return Response{Success: false, Error: "Unknown type"}
	}
}

// rulesFilePath is where the Win32 App installer (install.ps1) writes the
// tenant rule file.
func rulesFilePath() string {
	return filepath.Join(os.Getenv("ProgramData"), "PrivacyGuardrail", "company-secrets.json")
}

func loadPack() ([]CompanySecretRule, *PackMeta, error) {
	return loadPackFrom(rulesFilePath())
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
		return nil, nil, err
	}
	if len(data) > maxRulesFileBytes {
		return nil, nil, errors.New("company-secrets.json exceeds the size limit")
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
		SignatureState      string              `json:"signatureState"`
		Rules               []CompanySecretRule `json:"rules"`
	}
	if err := json.Unmarshal(data, &payload); err != nil {
		return nil, nil, err
	}
	if len(payload.Rules) > maxRules {
		return nil, nil, errors.New("company-secrets.json declares too many rules")
	}

	var pack *PackMeta
	if payload.SchemaVersion == nil {
		pack = &legacyPack
	} else {
		if *payload.SchemaVersion != 2 {
			return nil, nil, errors.New("company-secrets.json declares an unsupported schema version")
		}
		if payload.PackID == "" || payload.PackVersion == "" || payload.Publisher == "" ||
			payload.CreatedAt == "" || payload.MinExtensionVersion == "" || payload.KeyID == "" {
			return nil, nil, errors.New("company-secrets.json is missing required pack metadata")
		}
		signatureState := payload.SignatureState
		if signatureState == "" {
			signatureState = "unknown"
		}
		switch signatureState {
		case "verified", "unsigned-legacy", "invalid", "unknown":
		default:
			return nil, nil, errors.New("company-secrets.json declares an unknown signature state")
		}
		pack = &PackMeta{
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
	}

	enabled := make([]CompanySecretRule, 0, len(payload.Rules))
	for _, r := range payload.Rules {
		if !r.Enabled {
			continue
		}
		enabled = append(enabled, r)
	}
	return enabled, pack, nil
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
