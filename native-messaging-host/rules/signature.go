package rules

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
)

// SignatureHeader marks the key-aware signature format:
//
//	PG-SIG-1 <keyId> <base64 signature>
//
// A bare base64 signature is the legacy format and is verified against every
// trusted key.
const SignatureHeader = "PG-SIG-1"

// KeyID returns the stable fingerprint used to select a trusted key. It is the
// first 16 bytes of SHA-256(public key), hex encoded (32 characters). The ID is
// not secret and is safe to log.
func KeyID(publicKey ed25519.PublicKey) string {
	sum := sha256.Sum256(publicKey)
	return hex.EncodeToString(sum[:16])
}

// FormatSignature renders the key-aware signature file format.
func FormatSignature(keyID string, signature []byte) string {
	return fmt.Sprintf("%s %s %s\n", SignatureHeader, keyID, base64.StdEncoding.EncodeToString(signature))
}

// ParseSignature accepts the key-aware format and the legacy bare-base64
// format. keyID is empty for legacy signatures.
func ParseSignature(raw []byte) (keyID string, signature []byte, err error) {
	trimmed := strings.TrimSpace(string(raw))
	if trimmed == "" {
		return "", nil, errors.New("signature file is empty")
	}

	if strings.HasPrefix(trimmed, SignatureHeader) {
		fields := strings.Fields(trimmed)
		if len(fields) != 3 || fields[0] != SignatureHeader {
			return "", nil, fmt.Errorf("signature header must be %q <keyId> <base64 signature>", SignatureHeader)
		}
		keyID = fields[1]
		if len(keyID) != 32 {
			return "", nil, fmt.Errorf("signature key id must be 32 hex characters")
		}
		if _, err := hex.DecodeString(keyID); err != nil {
			return "", nil, fmt.Errorf("signature key id is not hex: %w", err)
		}
		signature, err = decodeSignatureBase64(fields[2])
		return keyID, signature, err
	}

	signature, err = decodeSignatureBase64(trimmed)
	return "", signature, err
}

func decodeSignatureBase64(value string) ([]byte, error) {
	decoded, err := base64.StdEncoding.DecodeString(value)
	if err != nil {
		return nil, fmt.Errorf("signature is not valid base64: %w", err)
	}
	if len(decoded) != ed25519.SignatureSize {
		return nil, fmt.Errorf("signature has %d bytes, expected %d", len(decoded), ed25519.SignatureSize)
	}
	return decoded, nil
}
