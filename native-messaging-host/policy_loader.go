package main

import (
	"crypto/ed25519"
	"encoding/base64"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"

	policy "privacyguardrail/native-messaging-host/policy"
	rules "privacyguardrail/native-messaging-host/rules"
)

// policyPublicKeyBase64 and policyPublicKeysBase64 are embedded at build time:
//
//	go build -ldflags "-X main.policyPublicKeysBase64=<old>,<new>"
//
// When empty the host runs in development mode and accepts unsigned bundles.
var (
	policyPublicKeyBase64  = ""
	policyPublicKeysBase64 = ""
)

// policyPathOverride lets tests point at a temporary bundle.
var policyPathOverride = ""

// LoadedPolicy is the verified view of a policy bundle.
type LoadedPolicy struct {
	Bundle            policy.Bundle
	Signature         string
	SignatureKeyID    string
	SignatureValid    bool
	SignatureRequired bool
}

func resolvePolicyPath() string {
	if policyPathOverride != "" {
		return policyPathOverride
	}
	if fromEnv := os.Getenv("PG_POLICY_PATH"); fromEnv != "" {
		return fromEnv
	}
	return filepath.Join(os.Getenv("ProgramData"), "PrivacyGuardrail", "policy.json")
}

func configuredPolicyKeys() (map[string]ed25519.PublicKey, bool, error) {
	rawKeys := make([]string, 0, 2)
	if strings.TrimSpace(policyPublicKeyBase64) != "" {
		rawKeys = append(rawKeys, strings.TrimSpace(policyPublicKeyBase64))
	}
	for _, raw := range strings.Split(policyPublicKeysBase64, ",") {
		if trimmed := strings.TrimSpace(raw); trimmed != "" {
			rawKeys = append(rawKeys, trimmed)
		}
	}
	if len(rawKeys) == 0 {
		if signingRequiredByBuild() {
			return nil, true, errors.New("policy public key is required in signed builds")
		}
		return nil, false, nil
	}

	keys := make(map[string]ed25519.PublicKey, len(rawKeys))
	for _, raw := range rawKeys {
		decoded, err := base64.StdEncoding.DecodeString(raw)
		if err != nil {
			return nil, true, fmt.Errorf("policy public key is not valid base64: %w", err)
		}
		if len(decoded) != ed25519.PublicKeySize {
			return nil, true, fmt.Errorf("policy public key has %d bytes, expected %d", len(decoded), ed25519.PublicKeySize)
		}
		key := ed25519.PublicKey(decoded)
		keys[rules.KeyID(key)] = key
	}
	return keys, true, nil
}

// loadPolicyBundle reads and verifies a policy bundle. A missing bundle is
// reported to the caller; an invalid signature or expiry rejects the file.
func loadPolicyBundle(path string) (LoadedPolicy, error) {
	loaded := LoadedPolicy{}

	data, err := os.ReadFile(path)
	if err != nil {
		return loaded, fmt.Errorf("read policy bundle: %w", err)
	}
	bundle, err := policy.Parse(data)
	if err != nil {
		return loaded, err
	}
	loaded.Bundle = bundle

	publicKeys, required, err := configuredPolicyKeys()
	if err != nil {
		return loaded, err
	}
	loaded.SignatureRequired = required
	if !required {
		return loaded, nil
	}

	rawSignature, err := os.ReadFile(path + ".sig")
	if err != nil {
		return loaded, fmt.Errorf("policy signature required but missing: %w", err)
	}
	keyID, signature, err := rules.ParseSignature(rawSignature)
	if err != nil {
		return loaded, err
	}

	if keyID != "" {
		publicKey, ok := publicKeys[keyID]
		if !ok {
			return loaded, fmt.Errorf("policy signature uses unknown key id %s", keyID)
		}
		if !ed25519.Verify(publicKey, data, signature) {
			return loaded, errors.New("policy signature is invalid")
		}
		loaded.SignatureKeyID = keyID
	} else {
		keyIDs := make([]string, 0, len(publicKeys))
		for id := range publicKeys {
			keyIDs = append(keyIDs, id)
		}
		sort.Strings(keyIDs)
		for _, id := range keyIDs {
			if ed25519.Verify(publicKeys[id], data, signature) {
				loaded.SignatureKeyID = id
				break
			}
		}
		if loaded.SignatureKeyID == "" {
			return loaded, errors.New("policy signature is invalid")
		}
	}

	loaded.SignatureValid = true
	loaded.Signature = base64.StdEncoding.EncodeToString(signature)
	return loaded, nil
}
