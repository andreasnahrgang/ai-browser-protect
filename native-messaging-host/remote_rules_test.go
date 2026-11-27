package main

import (
	"crypto/ed25519"
	"crypto/rand"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	rules "privacyguardrail/native-messaging-host/rules"
)

func withRemoteClient(t *testing.T, client *http.Client) {
	t.Helper()
	previous := remoteHTTPClient
	remoteHTTPClient = client
	t.Cleanup(func() { remoteHTTPClient = previous })
}

func signedRules(t *testing.T, data []byte, privateKey ed25519.PrivateKey) []byte {
	t.Helper()
	publicKey := privateKey.Public().(ed25519.PublicKey)
	return []byte(rules.FormatSignature(rules.KeyID(publicKey), ed25519.Sign(privateKey, data)))
}

func TestHandleRequestFetchRules(t *testing.T) {
	publicKey, privateKey, _ := ed25519.GenerateKey(rand.Reader)
	withPublicKeys(t, publicKey)

	data := []byte(validRulesJSON)
	signature := signedRules(t, data, privateKey)
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/rules.json":
			_, _ = w.Write(data)
		case "/rules.json.sig":
			_, _ = w.Write(signature)
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()
	withRemoteClient(t, server.Client())

	response := handleRequest(Request{
		Type:         "FETCH_RULES",
		URL:          server.URL + "/rules.json",
		SignatureURL: server.URL + "/rules.json.sig",
	}, testLogger())

	if !response.Success {
		t.Fatalf("unexpected failure: %+v", response)
	}
	if response.RulesCount != 1 || !response.SignatureValid || !response.SignatureRequired {
		t.Fatalf("unexpected response: %+v", response)
	}
	if response.RulesKeyID != rules.KeyID(publicKey) {
		t.Fatalf("keyId=%s", response.RulesKeyID)
	}
}

func TestHandleRequestFetchRulesRequiresSignatureKey(t *testing.T) {
	withPublicKeys(t)
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(validRulesJSON))
	}))
	defer server.Close()
	withRemoteClient(t, server.Client())

	response := handleRequest(Request{
		Type:         "FETCH_RULES",
		URL:          server.URL + "/rules.json",
		SignatureURL: server.URL + "/rules.json.sig",
	}, testLogger())

	if response.Success {
		t.Fatalf("expected rejection: %+v", response)
	}
}

func TestHandleRequestFetchRulesRejectsTampering(t *testing.T) {
	publicKey, privateKey, _ := ed25519.GenerateKey(rand.Reader)
	withPublicKeys(t, publicKey)

	data := []byte(validRulesJSON)
	signature := signedRules(t, data, privateKey)
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/rules.json" {
			_, _ = w.Write(append(data, ' '))
			return
		}
		_, _ = w.Write(signature)
	}))
	defer server.Close()
	withRemoteClient(t, server.Client())

	response := handleRequest(Request{
		Type:         "FETCH_RULES",
		URL:          server.URL + "/rules.json",
		SignatureURL: server.URL + "/rules.json.sig",
	}, testLogger())

	if response.Success {
		t.Fatalf("expected tamper rejection: %+v", response)
	}
}

func TestHandleRequestFetchRulesRejectsHTTPAndOversize(t *testing.T) {
	publicKey, _, _ := ed25519.GenerateKey(rand.Reader)
	withPublicKeys(t, publicKey)

	response := handleRequest(Request{
		Type:         "FETCH_RULES",
		URL:          "http://example.com/rules.json",
		SignatureURL: "http://example.com/rules.json.sig",
	}, testLogger())
	if response.Success {
		t.Fatalf("expected http rejection: %+v", response)
	}

	large := []byte(strings.Repeat("a", maxRemoteRulesBytes+1))
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write(large)
	}))
	defer server.Close()
	withRemoteClient(t, server.Client())

	response = handleRequest(Request{
		Type:         "FETCH_RULES",
		URL:          server.URL + "/rules.json",
		SignatureURL: server.URL + "/rules.json.sig",
	}, testLogger())
	if response.Success {
		t.Fatalf("expected size rejection: %+v", response)
	}
}
