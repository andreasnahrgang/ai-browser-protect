package main

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	rules "privacyguardrail/native-messaging-host/rules"
)

const (
	maxRemoteRulesBytes     = 2 << 20
	maxRemoteSignatureBytes = 4 << 10
	remoteRequestTimeout    = 10 * time.Second
)

// remoteHTTPClient is replaceable in tests so a TLS test server can be used.
var remoteHTTPClient = &http.Client{
	Timeout: remoteRequestTimeout,
	CheckRedirect: func(request *http.Request, via []*http.Request) error {
		if len(via) >= 3 {
			return fmt.Errorf("too many redirects")
		}
		if request.URL.Scheme != "https" {
			return fmt.Errorf("redirect must stay on https")
		}
		return nil
	},
}

func validateHTTPSURL(raw string) error {
	if raw == "" {
		return fmt.Errorf("URL is required")
	}
	if len(raw) > 2048 {
		return fmt.Errorf("URL exceeds 2048 characters")
	}
	parsed, err := url.Parse(raw)
	if err != nil {
		return fmt.Errorf("URL is invalid")
	}
	if parsed.Scheme != "https" || parsed.Host == "" {
		return fmt.Errorf("URL must be an absolute https URL")
	}
	if parsed.User != nil {
		return fmt.Errorf("URL must not contain user information")
	}
	return nil
}

func fetchLimited(rawURL string, maxBytes int64) ([]byte, error) {
	if err := validateHTTPSURL(rawURL); err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), remoteRequestTimeout)
	defer cancel()

	request, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return nil, fmt.Errorf("build request: %w", err)
	}
	response, err := remoteHTTPClient.Do(request)
	if err != nil {
		return nil, fmt.Errorf("request failed: %w", err)
	}
	defer response.Body.Close()

	if response.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("remote server returned status %d", response.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(response.Body, maxBytes+1))
	if err != nil {
		return nil, fmt.Errorf("read response: %w", err)
	}
	if int64(len(data)) > maxBytes {
		return nil, fmt.Errorf("response exceeds %d bytes", maxBytes)
	}
	return data, nil
}

// fetchRemoteRules downloads a signed bundle and verifies it against the
// embedded rule key ring. Remote delivery always requires a signature.
func fetchRemoteRules(bundleURL, signatureURL string) (LoadedRules, error) {
	loaded := LoadedRules{}

	if err := validateHTTPSURL(bundleURL); err != nil {
		return loaded, fmt.Errorf("unsigned rules URL: %w", err)
	}
	if err := validateHTTPSURL(signatureURL); err != nil {
		return loaded, fmt.Errorf("signature URL: %w", err)
	}

	publicKeys, required, err := configuredPublicKeys()
	if err != nil {
		return loaded, err
	}
	if !required {
		return loaded, fmt.Errorf("remote rules require an embedded signing key")
	}

	data, err := fetchLimited(bundleURL, maxRemoteRulesBytes)
	if err != nil {
		return loaded, err
	}
	signatureBytes, err := fetchLimited(signatureURL, maxRemoteSignatureBytes)
	if err != nil {
		return loaded, err
	}

	keyID, signature, err := verifyDetachedSignature(data, signatureBytes, publicKeys)
	if err != nil {
		return loaded, err
	}

	var payload rulesFile
	if err := json.Unmarshal(data, &payload); err != nil {
		return loaded, fmt.Errorf("parse remote rules: %w", err)
	}
	validation := rules.ValidateBundle(payload)
	if len(validation.Errors) > 0 {
		return loaded, fmt.Errorf("remote rules rejected: %s", strings.Join(validation.Errors, "; "))
	}

	sum := sha256.Sum256(data)
	loaded.RulesHash = hex.EncodeToString(sum[:])
	loaded.Rules = validation.Enabled
	loaded.Skipped = validation.Disabled
	loaded.SchemaVersion = validation.SchemaVersion
	loaded.Signature = base64.StdEncoding.EncodeToString(signature)
	loaded.SignatureKeyID = keyID
	loaded.SignatureValid = true
	loaded.SignatureRequired = true
	return loaded, nil
}
