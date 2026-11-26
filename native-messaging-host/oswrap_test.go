package main

import (
	"bytes"
	"encoding/base64"
	"errors"
	"testing"
)

type fakeKeyWrapper struct {
	available   bool
	provider    string
	wrapped     []byte
	key         []byte
	wrapErr     error
	unwrapErr   error
	deleteErr   error
	deleted     []string
	lastKeyID   string
	lastWrapped []byte
}

func (f *fakeKeyWrapper) Provider() string { return f.provider }
func (f *fakeKeyWrapper) Available() bool  { return f.available }
func (f *fakeKeyWrapper) Wrap(keyID string, dataKey []byte) ([]byte, error) {
	f.lastKeyID = keyID
	f.key = append([]byte(nil), dataKey...)
	return f.wrapped, f.wrapErr
}
func (f *fakeKeyWrapper) Unwrap(keyID string, wrapped []byte) ([]byte, error) {
	f.lastKeyID = keyID
	f.lastWrapped = append([]byte(nil), wrapped...)
	return f.key, f.unwrapErr
}
func (f *fakeKeyWrapper) Delete(keyID string) error {
	f.deleted = append(f.deleted, keyID)
	return f.deleteErr
}

const testKeyID = "0123456789abcdef0123456789abcdef"

func withFakeWrapper(t *testing.T, fake *fakeKeyWrapper) {
	t.Helper()
	previous := activeKeyWrapper
	activeKeyWrapper = fake
	t.Cleanup(func() { activeKeyWrapper = previous })
}

func testDataKey() []byte {
	key := make([]byte, vaultKeyBytes)
	for i := range key {
		key[i] = byte(i)
	}
	return key
}

func TestVaultKeyStatus(t *testing.T) {
	withFakeWrapper(t, &fakeKeyWrapper{available: true, provider: "fake"})

	response := handleRequest(Request{Type: "VAULT_KEY_STATUS"}, testLogger())

	if !response.Success || response.Provider != "fake" || !response.OsKeystoreAvailable {
		t.Fatalf("unexpected status response: %+v", response)
	}
}

func TestWrapVaultKey(t *testing.T) {
	fake := &fakeKeyWrapper{available: true, provider: "fake", wrapped: []byte("wrapped")}
	withFakeWrapper(t, fake)
	key := testDataKey()

	response := handleRequest(Request{
		Type:    "WRAP_VAULT_KEY",
		KeyID:   testKeyID,
		DataKey: base64.StdEncoding.EncodeToString(key),
	}, testLogger())

	if !response.Success {
		t.Fatalf("wrap failed: %+v", response)
	}
	if response.Provider != "fake" || response.KeyID != testKeyID {
		t.Fatalf("unexpected wrap response: %+v", response)
	}
	if response.WrappedKey != base64.StdEncoding.EncodeToString([]byte("wrapped")) {
		t.Fatalf("unexpected wrapped key: %q", response.WrappedKey)
	}
	if !bytes.Equal(fake.key, key) {
		t.Fatalf("wrapper did not receive the data key")
	}
}

func TestWrapVaultKeyRejectsInvalidInput(t *testing.T) {
	withFakeWrapper(t, &fakeKeyWrapper{available: true, provider: "fake"})

	cases := []Request{
		{Type: "WRAP_VAULT_KEY", KeyID: "short", DataKey: base64.StdEncoding.EncodeToString(testDataKey())},
		{Type: "WRAP_VAULT_KEY", KeyID: "ABCDEF0123456789", DataKey: base64.StdEncoding.EncodeToString(testDataKey())},
		{Type: "WRAP_VAULT_KEY", KeyID: testKeyID, DataKey: "not base64"},
		{Type: "WRAP_VAULT_KEY", KeyID: testKeyID, DataKey: base64.StdEncoding.EncodeToString([]byte("short"))},
	}
	for _, request := range cases {
		response := handleRequest(request, testLogger())
		if response.Success {
			t.Fatalf("expected rejection for %+v", request)
		}
	}
}

func TestWrapFailureDoesNotLeakKey(t *testing.T) {
	withFakeWrapper(t, &fakeKeyWrapper{
		available: true,
		provider:  "fake",
		wrapErr:   errors.New("provider detail with secret"),
	})

	response := handleRequest(Request{
		Type:    "WRAP_VAULT_KEY",
		KeyID:   testKeyID,
		DataKey: base64.StdEncoding.EncodeToString(testDataKey()),
	}, testLogger())

	if response.Success || response.Error != "os keystore wrap failed" {
		t.Fatalf("unexpected failure response: %+v", response)
	}
}

func TestUnwrapVaultKey(t *testing.T) {
	key := testDataKey()
	fake := &fakeKeyWrapper{available: true, provider: "fake", key: key}
	withFakeWrapper(t, fake)

	response := handleRequest(Request{
		Type:       "UNWRAP_VAULT_KEY",
		KeyID:      testKeyID,
		WrappedKey: base64.StdEncoding.EncodeToString([]byte("blob")),
	}, testLogger())

	if !response.Success || response.DataKey != base64.StdEncoding.EncodeToString(key) {
		t.Fatalf("unexpected unwrap response: %+v", response)
	}
	if !bytes.Equal(fake.lastWrapped, []byte("blob")) {
		t.Fatalf("wrapper did not receive the wrapped key")
	}
}

func TestUnwrapVaultKeyRejectsInvalidInput(t *testing.T) {
	withFakeWrapper(t, &fakeKeyWrapper{available: true, provider: "fake"})

	cases := []Request{
		{Type: "UNWRAP_VAULT_KEY", KeyID: "short", WrappedKey: "AA=="},
		{Type: "UNWRAP_VAULT_KEY", KeyID: testKeyID, WrappedKey: "not base64"},
	}
	for _, request := range cases {
		response := handleRequest(request, testLogger())
		if response.Success {
			t.Fatalf("expected rejection for %+v", request)
		}
	}
}

func TestDeleteVaultKey(t *testing.T) {
	fake := &fakeKeyWrapper{available: true, provider: "fake"}
	withFakeWrapper(t, fake)

	response := handleRequest(Request{Type: "DELETE_VAULT_KEY", KeyID: testKeyID}, testLogger())

	if !response.Success {
		t.Fatalf("delete failed: %+v", response)
	}
	if len(fake.deleted) != 1 || fake.deleted[0] != testKeyID {
		t.Fatalf("wrapper did not receive the delete: %+v", fake.deleted)
	}
}

func TestUnknownRequestTypeStillFails(t *testing.T) {
	response := handleRequest(Request{Type: "NOPE"}, testLogger())
	if response.Success || response.Error != "unknown request type" {
		t.Fatalf("unexpected response: %+v", response)
	}
}
