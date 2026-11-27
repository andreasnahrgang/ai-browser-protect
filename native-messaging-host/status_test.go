package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	fleet "privacyguardrail/native-messaging-host/fleet"
)

func withFleetStatusPath(t *testing.T, path string) {
	t.Helper()
	previous := fleetStatusPathOverride
	fleetStatusPathOverride = path
	t.Cleanup(func() { fleetStatusPathOverride = previous })
}

func statusPayload(t *testing.T, overrides map[string]any) json.RawMessage {
	t.Helper()
	payload := map[string]any{
		"schemaVersion":             fleet.SchemaVersion,
		"generatedAt":               1_800_000_000_000,
		"extensionVersion":          "0.5.0",
		"policySource":              "managed",
		"policyHash":                "a1b2c3d4",
		"policyLockedFields":        3,
		"policyErrors":              0,
		"companyRulesEnabled":       true,
		"rulesSchemaVersion":        2,
		"rulesCount":                7,
		"rulesSkipped":              0,
		"rulesKeyId":                "00112233445566778899aabbccddeeff",
		"signatureValid":            true,
		"signatureRequired":         true,
		"lastRulesSyncAt":           1_800_000_000_000,
		"lastRulesSyncSuccess":      true,
		"lastRulesSyncSource":       "intune",
		"lastSuccessfulRulesSyncAt": 1_800_000_000_000,
		"protectionEnabled":         true,
		"failClosed":                true,
	}
	for key, value := range overrides {
		payload[key] = value
	}
	data, err := json.Marshal(payload)
	if err != nil {
		t.Fatalf("marshal status: %v", err)
	}
	return data
}

func TestHandleRequestReportsFleetStatus(t *testing.T) {
	path := filepath.Join(t.TempDir(), "PrivacyGuardrail", "status.json")
	withFleetStatusPath(t, path)

	response := handleRequest(Request{
		Type:   "REPORT_STATUS",
		Status: statusPayload(t, map[string]any{"prompt": "SECRET-PROMPT"}),
	}, testLogger())

	if !response.Success {
		t.Fatalf("unexpected failure: %+v", response)
	}
	if response.StatusPath != path {
		t.Fatalf("statusPath=%s, want %s", response.StatusPath, path)
	}
	var snapshot fleet.Snapshot
	if err := json.Unmarshal(response.Status, &snapshot); err != nil {
		t.Fatalf("decode response status: %v", err)
	}
	if snapshot.HostVersion == nil || *snapshot.HostVersion != hostVersion {
		t.Fatalf("hostVersion=%v, want %s", snapshot.HostVersion, hostVersion)
	}
	if snapshot.StoredAt <= 0 {
		t.Fatalf("storedAt=%d, want a host timestamp", snapshot.StoredAt)
	}

	written, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read status: %v", err)
	}
	if strings.Contains(string(written), "SECRET-PROMPT") {
		t.Fatalf("status file contains caller content: %s", written)
	}
}

func TestHandleRequestGetsFleetStatus(t *testing.T) {
	path := filepath.Join(t.TempDir(), "PrivacyGuardrail", "status.json")
	withFleetStatusPath(t, path)

	failure := handleRequest(Request{Type: "GET_STATUS"}, testLogger())
	if failure.Success {
		t.Fatalf("expected failure before report: %+v", failure)
	}

	if response := handleRequest(Request{
		Type:   "REPORT_STATUS",
		Status: statusPayload(t, nil),
	}, testLogger()); !response.Success {
		t.Fatalf("report failed: %+v", response)
	}

	response := handleRequest(Request{Type: "GET_STATUS"}, testLogger())
	if !response.Success {
		t.Fatalf("get failed: %+v", response)
	}
	var snapshot fleet.Snapshot
	if err := json.Unmarshal(response.Status, &snapshot); err != nil {
		t.Fatalf("decode status: %v", err)
	}
	if snapshot.RulesCount != 7 || !snapshot.SignatureValid {
		t.Fatalf("unexpected snapshot: %+v", snapshot)
	}
}

func TestHandleRequestRejectsInvalidFleetStatus(t *testing.T) {
	path := filepath.Join(t.TempDir(), "PrivacyGuardrail", "status.json")
	withFleetStatusPath(t, path)

	response := handleRequest(Request{
		Type:   "REPORT_STATUS",
		Status: statusPayload(t, map[string]any{"schemaVersion": 99}),
	}, testLogger())
	if response.Success || response.Error == "" {
		t.Fatalf("expected rejection, got %+v", response)
	}
	if _, err := os.Stat(path); !os.IsNotExist(err) {
		t.Fatalf("invalid status must not be written, stat err=%v", err)
	}

	missing := handleRequest(Request{Type: "REPORT_STATUS"}, testLogger())
	if missing.Success {
		t.Fatal("expected a missing-payload failure")
	}
}
