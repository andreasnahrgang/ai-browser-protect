package main

import (
	"bytes"
	"encoding/json"
	"os"
	"testing"

	siem "privacyguardrail/native-messaging-host/siem"
)

func decodeSiemStatus(t *testing.T, response Response) siem.Status {
	t.Helper()
	if len(response.SiemStatus) == 0 {
		t.Fatalf("response has no siemStatus: %+v", response)
	}
	var status siem.Status
	if err := json.Unmarshal(response.SiemStatus, &status); err != nil {
		t.Fatalf("unmarshal siemStatus: %v", err)
	}
	return status
}

func TestGetSiemStatusReportsHostConfigWithoutSecrets(t *testing.T) {
	withSiemTestSpool(t)

	response := handleRequest(Request{
		Type: "GET_SIEM_STATUS",
		Siem: []byte(`{"enabled":true,"authMode":"bearer"}`),
	}, auditTestLogger())

	if !response.Success {
		t.Fatalf("response = %+v, want success", response)
	}
	status := decodeSiemStatus(t, response)
	if !status.Enabled || status.AuthMode != siem.AuthModeBearer {
		t.Fatalf("status = %+v, want enabled bearer", status)
	}
	if status.EndpointHost != "siem.example" {
		t.Fatalf("endpointHost = %q, want the host only", status.EndpointHost)
	}
	if status.CertPresent {
		t.Fatalf("status = %+v, want no certificate in a bearer deployment", status)
	}
	if status.SpoolEntries != 0 {
		t.Fatalf("spoolEntries = %d, want 0", status.SpoolEntries)
	}

	// ADR 0021 §8/T49: no token, no path, no query crosses the wire.
	for _, secret := range []string{"host-token", "/ingest", "siem-host.json", "spool.jsonl"} {
		if bytes.Contains(response.SiemStatus, []byte(secret)) {
			t.Fatalf("siemStatus leaks %q: %s", secret, response.SiemStatus)
		}
	}
}

func TestGetSiemStatusIsReadOnly(t *testing.T) {
	path := withSiemTestSpool(t)

	response := handleRequest(Request{Type: "GET_SIEM_STATUS"}, auditTestLogger())
	if !response.Success {
		t.Fatalf("response = %+v, want success even without a wire block", response)
	}
	if status := decodeSiemStatus(t, response); status.Enabled {
		t.Fatalf("status = %+v, want disabled without an opt-in", status)
	}
	if _, err := os.Stat(path); !os.IsNotExist(err) {
		t.Fatalf("GET_SIEM_STATUS must not create the spool, stat err = %v", err)
	}
}

func TestGetSiemStatusRejectsWireEndpointAndToken(t *testing.T) {
	withSiemTestSpool(t)
	hostConfig := readSiemHostConfig(t)

	for _, wire := range []string{
		`{"enabled":true,"endpoint":"https://attacker.example/ingest"}`,
		`{"enabled":true,"authToken":"attacker-token"}`,
	} {
		response := handleRequest(Request{Type: "GET_SIEM_STATUS", Siem: []byte(wire)}, auditTestLogger())
		if response.Success || len(response.SiemStatus) != 0 {
			t.Fatalf("wire config %s must be rejected (T50), got %+v", wire, response)
		}
	}
	if readSiemHostConfig(t) != hostConfig {
		t.Fatal("the host-local config must never be rewritten from the request")
	}
}

func TestValidateSiemConfigAcceptsHostLocalBearer(t *testing.T) {
	withSiemTestSpool(t)

	response := handleRequest(Request{
		Type: "VALIDATE_SIEM_CONFIG",
		Siem: []byte(`{"enabled":true,"authMode":"bearer"}`),
	}, auditTestLogger())

	if !response.Success || len(response.SiemValidation) == 0 {
		t.Fatalf("response = %+v, want a validation payload", response)
	}
	var validation siem.Validation
	if err := json.Unmarshal(response.SiemValidation, &validation); err != nil {
		t.Fatalf("unmarshal siemValidation: %v", err)
	}
	if !validation.Valid || len(validation.Errors) != 0 {
		t.Fatalf("validation = %+v, want valid", validation)
	}
}

func TestValidateSiemConfigReportsClassWithoutSecrets(t *testing.T) {
	withSiemTestSpool(t)
	// mTLS selected, but no certificate material is configured host-locally.
	writeSiemHostConfig(t, `{"endpoint":"https://siem.example/ingest"}`)

	response := handleRequest(Request{
		Type: "VALIDATE_SIEM_CONFIG",
		Siem: []byte(`{"enabled":true,"authMode":"mtls"}`),
	}, auditTestLogger())

	if !response.Success {
		t.Fatalf("response = %+v, want the check to run", response)
	}
	var validation siem.Validation
	if err := json.Unmarshal(response.SiemValidation, &validation); err != nil {
		t.Fatalf("unmarshal siemValidation: %v", err)
	}
	if validation.Valid {
		t.Fatalf("validation = %+v, want invalid", validation)
	}
	if len(validation.Errors) != 1 || validation.Errors[0] != string(siem.ErrCertMissing) {
		t.Fatalf("errors = %v, want cert_missing", validation.Errors)
	}
	for _, secret := range []string{"siem.example/ingest", "siem-host.json", "token"} {
		if bytes.Contains(response.SiemValidation, []byte(secret)) {
			t.Fatalf("siemValidation leaks %q: %s", secret, response.SiemValidation)
		}
	}
}
