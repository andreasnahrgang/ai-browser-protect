package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	rules "privacyguardrail/native-messaging-host/rules"
)

func testRule(id int, pattern, entity, replacement string, priority int) rules.Rule {
	return rules.Rule{
		ID:                  fmt.Sprintf("00000000-0000-4000-8000-%012d", id),
		Pattern:             pattern,
		EntityType:          entity,
		ReplacementTemplate: replacement,
		Priority:            priority,
		Enabled:             true,
		Source:              "intune",
		Version:             1,
	}
}

func writeBundle(t *testing.T, bundle rules.Bundle) string {
	t.Helper()
	data, err := json.Marshal(bundle)
	if err != nil {
		t.Fatalf("marshal bundle: %v", err)
	}
	path := filepath.Join(t.TempDir(), "company-secrets.json")
	if err := os.WriteFile(path, data, 0o600); err != nil {
		t.Fatalf("write bundle: %v", err)
	}
	return path
}

func writeCorpus(t *testing.T, text string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "sample.txt")
	if err := os.WriteFile(path, []byte(text), 0o600); err != nil {
		t.Fatalf("write corpus: %v", err)
	}
	return path
}

func runCLI(t *testing.T, args ...string) (int, string, string) {
	t.Helper()
	var stdout, stderr bytes.Buffer
	code := run(args, &stdout, &stderr)
	return code, stdout.String(), stderr.String()
}

func TestRunPassesValidBundle(t *testing.T) {
	path := writeBundle(t, rules.Bundle{SchemaVersion: 2, Rules: []rules.Rule{
		testRule(1, "PRJ-[A-Z]{3}-\\d{4}", "PROJECT_CODE", "ANON_$1", 150),
	}})
	corpus := writeCorpus(t, "Project PRJ-ABC-1234 and nothing else.")

	code, stdout, stderr := runCLI(t, "-in", path, "-corpus", corpus)

	if code != 0 {
		t.Fatalf("code=%d stderr=%s", code, stderr)
	}
	if !strings.Contains(stdout, "Result: PASS") {
		t.Fatalf("stdout=%s", stdout)
	}
}

func TestRunFailsInvalidBundle(t *testing.T) {
	path := writeBundle(t, rules.Bundle{SchemaVersion: 2, Rules: []rules.Rule{
		testRule(1, "(", "PROJECT_CODE", "ANON_$1", 150),
	}})
	corpus := writeCorpus(t, "anything")

	code, stdout, _ := runCLI(t, "-in", path, "-corpus", corpus)

	if code != 1 {
		t.Fatalf("code=%d, want 1", code)
	}
	if !strings.Contains(stdout, "ERROR") || !strings.Contains(stdout, "Result: FAIL") {
		t.Fatalf("stdout=%s", stdout)
	}
}

func TestRunStrictTurnsWarningsIntoFailure(t *testing.T) {
	path := writeBundle(t, rules.Bundle{SchemaVersion: 2, Rules: []rules.Rule{
		testRule(1, "PRJ-[A-Z]{3}", "PROJECT_CODE", "ANON_$1", 150),
		testRule(2, "PRJ-.{3}", "PROJECT_CODE", "ANON_$1", 150),
	}})
	corpus := writeCorpus(t, "PRJ-ABC")

	code, _, _ := runCLI(t, "-in", path, "-corpus", corpus)
	if code != 0 {
		t.Fatalf("non-strict code=%d, want 0", code)
	}
	code, stdout, _ := runCLI(t, "-in", path, "-corpus", corpus, "-strict")
	if code != 1 {
		t.Fatalf("strict code=%d, want 1", code)
	}
	if !strings.Contains(stdout, "WARNING") {
		t.Fatalf("stdout=%s", stdout)
	}
}

func TestRunJSONReport(t *testing.T) {
	path := writeBundle(t, rules.Bundle{SchemaVersion: 2, Rules: []rules.Rule{
		testRule(1, "PRJ-[A-Z]{3}", "PROJECT_CODE", "ANON_$1", 150),
	}})
	corpus := writeCorpus(t, "PRJ-ABC")

	code, stdout, _ := runCLI(t, "-in", path, "-corpus", corpus, "-json")
	if code != 0 {
		t.Fatalf("code=%d, want 0", code)
	}

	var decoded report
	if err := json.Unmarshal([]byte(stdout), &decoded); err != nil {
		t.Fatalf("decode report: %v\n%s", err, stdout)
	}
	if decoded.Result != "pass" || decoded.Enabled != 1 || decoded.Matches != 1 {
		t.Fatalf("report=%+v", decoded)
	}
}

func TestRunRequiresInput(t *testing.T) {
	code, _, stderr := runCLI(t)
	if code != 2 {
		t.Fatalf("code=%d, want 2", code)
	}
	if !strings.Contains(stderr, "-in is required") {
		t.Fatalf("stderr=%s", stderr)
	}
}
