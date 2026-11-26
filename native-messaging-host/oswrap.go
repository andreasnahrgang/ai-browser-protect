package main

import (
	"encoding/base64"
	"errors"
	"fmt"
	"regexp"
)

const (
	vaultKeyBytes    = 32
	maxKeyIDLength   = 64
	minKeyIDLength   = 16
	keychainService  = "com.privacyguardrail.vault"
	libsecretService = "com.privacyguardrail.vault"
)

var keyIDPattern = regexp.MustCompile(`^[a-f0-9]{16,64}$`)

// osKeyWrapper stores or protects the vault data key with the platform
// keystore. Implementations never log key material.
type osKeyWrapper interface {
	Provider() string
	Available() bool
	Wrap(keyID string, dataKey []byte) ([]byte, error)
	Unwrap(keyID string, wrapped []byte) ([]byte, error)
	Delete(keyID string) error
}

var activeKeyWrapper osKeyWrapper = defaultKeyWrapper()

func validateKeyID(keyID string) error {
	if len(keyID) < minKeyIDLength || len(keyID) > maxKeyIDLength {
		return fmt.Errorf("keyId length is outside %d..%d", minKeyIDLength, maxKeyIDLength)
	}
	if !keyIDPattern.MatchString(keyID) {
		return errors.New("keyId must be lowercase hex")
	}
	return nil
}

func decodeDataKey(encoded string) ([]byte, error) {
	key, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		return nil, errors.New("dataKey is not valid base64")
	}
	if len(key) != vaultKeyBytes {
		return nil, fmt.Errorf("dataKey has %d bytes, expected %d", len(key), vaultKeyBytes)
	}
	return key, nil
}

func decodeWrappedKey(encoded string) ([]byte, error) {
	if encoded == "" {
		return nil, nil
	}
	wrapped, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		return nil, errors.New("wrappedKey is not valid base64")
	}
	if len(wrapped) == 0 || len(wrapped) > maxMessageBytes {
		return nil, errors.New("wrappedKey has an invalid length")
	}
	return wrapped, nil
}

func encodeDataKey(key []byte) string {
	return base64.StdEncoding.EncodeToString(key)
}
