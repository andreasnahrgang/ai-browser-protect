package main

import (
	"encoding/binary"
	"encoding/json"
	"errors"
	"io"
	"log"
	"os"
	"path/filepath"
	"regexp"
)

type Request struct {
	Type string `json:"type"`
}

type Response struct {
	Success bool                 `json:"success"`
	Rules   []CompanySecretRule  `json:"rules,omitempty"`
	Error   string               `json:"error,omitempty"`
}

type CompanySecretRule struct {
	ID                 string `json:"id"`
	Pattern            string `json:"pattern"`
	EntityType         string `json:"entityType"`
	ReplacementTemplate string `json:"replacementTemplate"`
	Priority           int    `json:"priority"`
	Enabled            bool   `json:"enabled"`
	Source             string `json:"source"`
	LastSynced         int64  `json:"lastSynced"`
	Version            int    `json:"version"`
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
		
		switch req.Type {
		case "GET_RULES":
			rules, err := loadRules()
			if err != nil {
				sendResponse(Response{Success: false, Error: err.Error()})
				continue
			}
			sendResponse(Response{Success: true, Rules: rules})
			
		case "PING":
			sendResponse(Response{Success: true})
			
		default:
			sendResponse(Response{Success: false, Error: "Unknown type"})
		}
	}
}

func loadRules() ([]CompanySecretRule, error) {
	// Path written by Win32 App install.ps1
	path := filepath.Join(os.Getenv("ProgramData"), "PrivacyGuardrail", "company-secrets.json")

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
	
	// Filter enabled + valid regex
	var valid []CompanySecretRule
	for _, r := range payload.Rules {
		if !r.Enabled {
			continue
		}
		if _, err := regexp.Compile(r.Pattern); err != nil {
			log.Printf("Invalid regex in rule %s: %v", r.ID, err)
			continue
		}
		valid = append(valid, r)
	}
	return valid, nil
}

func sendResponse(resp Response) {
	data, _ := json.Marshal(resp)
	length := uint32(len(data))
	binary.Write(os.Stdout, binary.LittleEndian, length)
	os.Stdout.Write(data)
}