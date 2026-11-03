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
	Error   string              `json:"error,omitempty"`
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
		rules, err := loadRules()
		if err != nil {
			return Response{Success: false, Error: err.Error()}
		}
		return Response{Success: true, Rules: rules}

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

func loadRules() ([]CompanySecretRule, error) {
	return loadRulesFrom(rulesFilePath())
}

// loadRulesFrom reads and validates the tenant rule file at path.
//
// Only the `enabled` flag is adjudicated here. Regex validity deliberately is
// NOT: Go's RE2 engine rejects constructs that the extension's authoritative
// Rust `regex` pipeline accepts (lookarounds, POSIX character classes, its own
// named-group syntax). Dropping a rule because RE2 cannot compile it would
// turn a dialect difference into a silent company-secret detection gap.
// The extension submits every enabled rule to the WASM pipeline and prunes the
// active set from that pipeline's accept/reject report — see the rule
// provenance contract in src/background/company-secrets-sync.ts.
func loadRulesFrom(path string) ([]CompanySecretRule, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	if len(data) > maxRulesFileBytes {
		return nil, errors.New("company-secrets.json exceeds the size limit")
	}

	var payload struct {
		Rules []CompanySecretRule `json:"rules"`
	}
	if err := json.Unmarshal(data, &payload); err != nil {
		return nil, err
	}
	if len(payload.Rules) > maxRules {
		return nil, errors.New("company-secrets.json declares too many rules")
	}

	enabled := make([]CompanySecretRule, 0, len(payload.Rules))
	for _, r := range payload.Rules {
		if !r.Enabled {
			continue
		}
		enabled = append(enabled, r)
	}
	return enabled, nil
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
