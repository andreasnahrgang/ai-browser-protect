package main

import (
	"bufio"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
)

const (
	// protocolVersion is the current host protocol. Requests without a version
	// are treated as v1; the response always carries the current version.
	protocolVersion = 3

	// maxMessageBytes is the 1 MiB frame limit Chrome enforces in both
	// directions. Rejecting earlier keeps a corrupt stream from allocating.
	maxMessageBytes = 1 << 20
)

var (
	ErrMessageTooLarge = errors.New("message exceeds the 1 MiB limit")
	ErrEmptyMessage    = errors.New("empty message")
)

// Request is the framed JSON body sent by the extension.
type Request struct {
	ProtocolVersion     int             `json:"protocolVersion,omitempty"`
	Type                string          `json:"type"`
	RequestID           string          `json:"requestId,omitempty"`
	KeyID               string          `json:"keyId,omitempty"`
	DataKey             string          `json:"dataKey,omitempty"`
	WrappedKey          string          `json:"wrappedKey,omitempty"`
	Status              json.RawMessage `json:"status,omitempty"`
	LastRollbackCounter *int64          `json:"lastRollbackCounter,omitempty"`
	URL                 string          `json:"url,omitempty"`
	SignatureURL        string          `json:"signatureUrl,omitempty"`
	Events              []string        `json:"events,omitempty"`
	LastSequence        int64           `json:"lastSequence,omitempty"`
	Siem                json.RawMessage `json:"siem,omitempty"`
	AuditAnchor         json.RawMessage `json:"auditAnchor,omitempty"`
}

// Response is the framed JSON body sent back to the extension.
type Response struct {
	ProtocolVersion         int                 `json:"protocolVersion"`
	Success                 bool                `json:"success"`
	Error                   string              `json:"error,omitempty"`
	Rules                   []CompanySecretRule `json:"rules,omitempty"`
	RulesHash               string              `json:"rulesHash,omitempty"`
	Signature               string              `json:"signature,omitempty"`
	RulesKeyID              string              `json:"rulesKeyId,omitempty"`
	SignatureValid          bool                `json:"signatureValid"`
	SignatureRequired       bool                `json:"signatureRequired"`
	RulesLoaded             bool                `json:"rulesLoaded"`
	RulesCount              int                 `json:"rulesCount"`
	RulesSkipped            int                 `json:"rulesSkipped"`
	SchemaVersion           int                 `json:"schemaVersion,omitempty"`
	HostVersion             string              `json:"hostVersion,omitempty"`
	Provider                string              `json:"provider,omitempty"`
	KeyID                   string              `json:"keyId,omitempty"`
	WrappedKey              string              `json:"wrappedKey,omitempty"`
	DataKey                 string              `json:"dataKey,omitempty"`
	OsKeystoreAvailable     bool                `json:"osKeystoreAvailable"`
	StatusPath              string              `json:"statusPath,omitempty"`
	Status                  json.RawMessage     `json:"status,omitempty"`
	Policy                  json.RawMessage     `json:"policy,omitempty"`
	PolicyVersion           int                 `json:"policyVersion,omitempty"`
	PolicyIssuedAt          int64               `json:"policyIssuedAt,omitempty"`
	PolicyExpiresAt         int64               `json:"policyExpiresAt,omitempty"`
	PolicyRollbackCounter   int64               `json:"policyRollbackCounter,omitempty"`
	PolicyKeyID             string              `json:"policyKeyId,omitempty"`
	PolicySignatureValid    bool                `json:"policySignatureValid"`
	PolicySignatureRequired bool                `json:"policySignatureRequired"`
	PackID                  string              `json:"packId,omitempty"`
	PackVersion             string              `json:"packVersion,omitempty"`
	PackPublisher           string              `json:"packPublisher,omitempty"`
	PackTenantID            string              `json:"packTenantId,omitempty"`
	PackSignatureState      string              `json:"packSignatureState,omitempty"`
	PackMinExtensionVersion string              `json:"packMinExtensionVersion,omitempty"`
	Accepted                int                 `json:"accepted,omitempty"`
	LastSequence            int64               `json:"lastSequence,omitempty"`
	AuditAnchor             json.RawMessage     `json:"auditAnchor,omitempty"`
	SiemStatus              json.RawMessage     `json:"siemStatus,omitempty"`
	SiemValidation          json.RawMessage     `json:"siemValidation,omitempty"`
}

func failure(message string) Response {
	return Response{
		ProtocolVersion: protocolVersion,
		Success:         false,
		Error:           message,
	}
}

// readMessage reads one length-prefixed frame. io.ReadFull is required here:
// a plain Read may return a short body when the pipe delivers in chunks.
func readMessage(reader io.Reader) ([]byte, error) {
	var header [4]byte
	if _, err := io.ReadFull(reader, header[:]); err != nil {
		return nil, err
	}

	length := binary.LittleEndian.Uint32(header[:])
	if length == 0 {
		return nil, ErrEmptyMessage
	}
	if length > maxMessageBytes {
		return nil, fmt.Errorf("%w: %d bytes", ErrMessageTooLarge, length)
	}

	body := make([]byte, length)
	if _, err := io.ReadFull(reader, body); err != nil {
		return nil, err
	}
	return body, nil
}

// writeMessage writes one frame and flushes it. The buffer keeps a short write
// from silently truncating the response.
func writeMessage(writer *bufio.Writer, value any) error {
	payload, err := json.Marshal(value)
	if err != nil {
		return err
	}
	if len(payload) > maxMessageBytes {
		return fmt.Errorf("%w: %d bytes", ErrMessageTooLarge, len(payload))
	}

	var header [4]byte
	binary.LittleEndian.PutUint32(header[:], uint32(len(payload)))
	if _, err := writer.Write(header[:]); err != nil {
		return err
	}
	if _, err := writer.Write(payload); err != nil {
		return err
	}
	return writer.Flush()
}
