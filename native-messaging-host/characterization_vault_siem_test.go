package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

// Characterization tests for the vault and SIEM error arms of handleRequest
// (main.go L402-626). They pin the current behavior, including known bugs.

func TestUnwrapVaultKeyFailure(t *testing.T) {
	fake := &fakeKeyWrapper{
		available: true,
		provider:  "fake",
		unwrapErr: errors.New("provider detail with secret"),
	}
	withFakeWrapper(t, fake)

	response := handleRequest(Request{
		Type:       "UNWRAP_VAULT_KEY",
		KeyID:      testKeyID,
		WrappedKey: base64.StdEncoding.EncodeToString([]byte("blob")),
	}, testLogger())

	if response.Success || response.Error != "os keystore unwrap failed" {
		t.Fatalf("response = %+v, want failure with fixed message", response)
	}
	if response.DataKey != "" || response.Provider != "" || response.KeyID != "" {
		t.Fatalf("failure response leaked fields: %+v", response)
	}
	if !bytes.Equal(fake.lastWrapped, []byte("blob")) {
		t.Fatalf("wrapper did not receive the wrapped key: %q", fake.lastWrapped)
	}
}

func TestDeleteVaultKeyFailure(t *testing.T) {
	cases := []struct {
		name        string
		keyID       string
		deleteErr   error
		wantError   string
		wantDeletes int
	}{
		{name: "short key id", keyID: "short", wantError: "keyId length is outside 16..64"},
		{name: "non hex key id", keyID: "ABCDEF0123456789", wantError: "keyId must be lowercase hex"},
		{name: "delete fails", keyID: testKeyID, deleteErr: errors.New("provider detail with secret"), wantError: "os keystore delete failed", wantDeletes: 1},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			fake := &fakeKeyWrapper{available: true, provider: "fake", deleteErr: tc.deleteErr}
			withFakeWrapper(t, fake)

			response := handleRequest(Request{Type: "DELETE_VAULT_KEY", KeyID: tc.keyID}, testLogger())

			if response.Success || response.Error != tc.wantError {
				t.Fatalf("response = %+v, want failure %q", response, tc.wantError)
			}
			if len(fake.deleted) != tc.wantDeletes {
				t.Fatalf("delete calls = %d, want %d", len(fake.deleted), tc.wantDeletes)
			}
		})
	}
}

func TestGetSiemStatusHostConfigInvalid(t *testing.T) {
	cases := []struct {
		name string
		body string
	}{
		{name: "malformed json", body: `not-json`},
		{name: "unknown field", body: `{"endpoint":"https://siem.example/ingest","unknown":true}`},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			withSiemTestSpool(t)
			writeSiemHostConfig(t, tc.body)

			response := handleRequest(Request{Type: "GET_SIEM_STATUS"}, auditTestLogger())

			if response.Success || response.Error != "siem host config is invalid" || len(response.SiemStatus) != 0 {
				t.Fatalf("response = %+v, want host config failure", response)
			}
		})
	}
}

func TestGetSiemStatusSpoolPathUnavailable(t *testing.T) {
	// windows: HOME/XDG_CACHE_HOME do not drive os.UserCacheDir; path-unavailable simulation not portable — see W1.5
	if runtime.GOOS == "windows" {
		t.Skip("windows: path-unavailable simulation not portable — see W1.5")
	}
	withSiemTestSpool(t)
	siemSpoolPathOverride = ""
	t.Setenv("HOME", "")
	t.Setenv("XDG_CACHE_HOME", "")

	response := handleRequest(Request{Type: "GET_SIEM_STATUS"}, auditTestLogger())

	if response.Success || response.Error != "siem spool unavailable" || len(response.SiemStatus) != 0 {
		t.Fatalf("response = %+v, want spool unavailable", response)
	}
}

func TestValidateSiemConfigHostConfigInvalid(t *testing.T) {
	cases := []struct {
		name string
		body string
	}{
		{name: "malformed json", body: `not-json`},
		{name: "unknown field", body: `{"endpoint":"https://siem.example/ingest","unknown":true}`},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			withSiemTestSpool(t)
			writeSiemHostConfig(t, tc.body)

			response := handleRequest(Request{
				Type: "VALIDATE_SIEM_CONFIG",
				Siem: []byte(`{"enabled":true,"authMode":"bearer"}`),
			}, auditTestLogger())

			if response.Success || response.Error != "siem host config is invalid" || len(response.SiemValidation) != 0 {
				t.Fatalf("response = %+v, want host config failure", response)
			}
		})
	}
}

func TestAuditBatchErrorPhases(t *testing.T) {
	enabledBearer := []byte(`{"enabled":true,"authMode":"bearer"}`)

	cases := []struct {
		name            string
		setup           func(t *testing.T)
		request         Request
		wantError       string
		wantSpoolAbsent bool
		wantSpoolEmpty  bool
	}{
		{
			name: "host config invalid",
			setup: func(t *testing.T) {
				withSiemTestSpool(t)
				stubSiemSender(t, func(context.Context, [][]byte) error { return nil })
				writeSiemHostConfig(t, `not-json`)
			},
			request:   Request{Type: "AUDIT_BATCH", Events: []string{`{"id":1}`}, Siem: enabledBearer},
			wantError: "siem host config is invalid",
		},
		{
			name: "sender construction fails",
			setup: func(t *testing.T) {
				withSiemTestSpool(t)
				writeSiemHostConfig(t, `{"endpoint":"https://siem.example/ingest"}`)
				stubSiemSender(t, nil)
			},
			request:         Request{Type: "AUDIT_BATCH", Events: []string{`{"id":1}`}, Siem: []byte(`{"enabled":true,"authMode":"mtls"}`)},
			wantError:       "siem authentication is not available",
			wantSpoolAbsent: true,
		},
		{
			name: "spool path unavailable",
			setup: func(t *testing.T) {
				withSiemTestSpool(t)
				stubSiemSender(t, func(context.Context, [][]byte) error { return nil })
				siemSpoolPathOverride = ""
				t.Setenv("HOME", "")
				t.Setenv("XDG_CACHE_HOME", "")
			},
			request:   Request{Type: "AUDIT_BATCH", Events: []string{`{"id":1}`}, Siem: enabledBearer},
			wantError: "siem spool unavailable",
		},
		{
			name: "spool open fails",
			setup: func(t *testing.T) {
				withSiemTestSpool(t)
				stubSiemSender(t, func(context.Context, [][]byte) error { return nil })
				blocker := filepath.Join(t.TempDir(), "blocker")
				if err := os.WriteFile(blocker, []byte("x"), 0o600); err != nil {
					t.Fatalf("write blocker: %v", err)
				}
				siemSpoolPathOverride = filepath.Join(blocker, "spool.jsonl")
			},
			request:   Request{Type: "AUDIT_BATCH", Events: []string{`{"id":1}`}, Siem: enabledBearer},
			wantError: "siem spool unavailable",
		},
		{
			name: "event rejected",
			setup: func(t *testing.T) {
				withSiemTestSpool(t)
				stubSiemSender(t, func(context.Context, [][]byte) error { return nil })
			},
			request:        Request{Type: "AUDIT_BATCH", Events: []string{`{"id":1}`, "not-json"}, Siem: enabledBearer},
			wantError:      "an audit event was rejected",
			wantSpoolEmpty: true,
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			// windows: HOME/XDG_CACHE_HOME do not drive os.UserCacheDir; path-unavailable simulation not portable — see W1.5
			if runtime.GOOS == "windows" && tc.name == "spool path unavailable" {
				t.Skip("windows: path-unavailable simulation not portable — see W1.5")
			}
			tc.setup(t)
			response := handleRequest(tc.request, auditTestLogger())
			if response.Success || response.Error != tc.wantError {
				t.Fatalf("response = %+v, want failure %q", response, tc.wantError)
			}
			if tc.wantSpoolAbsent {
				if _, err := os.Stat(siemSpoolPathOverride); !os.IsNotExist(err) {
					t.Fatalf("spool must not exist after %s, stat err = %v", tc.name, err)
				}
			}
			if tc.wantSpoolEmpty {
				if data, err := os.ReadFile(siemSpoolPathOverride); err == nil && len(data) != 0 {
					t.Fatalf("rejected batch must spool nothing, got %q", data)
				}
			}
		})
	}
}

func TestAuditBatchDuplicateSpoolOnReplay(t *testing.T) {
	path := withSiemTestSpool(t)
	stubSiemSender(t, func(context.Context, [][]byte) error {
		return errors.New("endpoint unavailable")
	})

	request := Request{
		Type:         "AUDIT_BATCH",
		Events:       []string{`{"id":1}`, `{"id":2}`},
		LastSequence: 7,
		Siem:         []byte(`{"enabled":true,"authMode":"bearer"}`),
	}
	for attempt := 1; attempt <= 2; attempt++ {
		response := handleRequest(request, auditTestLogger())
		if !response.Success || response.Accepted != 2 || response.LastSequence != 7 {
			t.Fatalf("attempt %d: response = %+v, want success with echoed accepted=2, lastSequence=7", attempt, response)
		}
	}

	// BUG(pinned): main.go L599 appends every replay blindly and L620-626 echo
	// the request's accepted/lastSequence without idempotency or dedup, so the
	// same events land in the spool twice (at-least-once duplicate). Documented,
	// not fixed.
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read spool: %v", err)
	}
	lines := 0
	counts := map[string]int{}
	for _, line := range bytes.Split(data, []byte("\n")) {
		line = bytes.TrimSpace(line)
		if len(line) == 0 {
			continue
		}
		lines++
		counts[string(line)]++
	}
	if lines != 4 || counts[`{"id":1}`] != 2 || counts[`{"id":2}`] != 2 {
		t.Fatalf("spool lines = %d, counts = %v, want both events duplicated", lines, counts)
	}
}
