package packs

import (
	"encoding/json"
	"os"
	"strings"
	"testing"
)

// The extension rejects every rule in this file. If the host served one
// anyway, the extension would drop the whole bundle with no PACK_ code, which
// is the failure class the field checks exist to prevent. The TypeScript test
// tests/shared/reject-matrix.test.ts reads the same bytes, so a check added on
// one side only shows up here.
func TestRejectMatrixHostRejectsWhatTheExtensionRejects(t *testing.T) {
	raw, err := os.ReadFile("../../packs/fixtures/reject-cases.json")
	if err != nil {
		t.Fatalf("read reject matrix: %v", err)
	}
	var matrix struct {
		Cases []struct {
			Name  string `json:"name"`
			Rules []Rule `json:"rules"`
		} `json:"cases"`
	}
	if err := json.Unmarshal(raw, &matrix); err != nil {
		t.Fatalf("parse reject matrix: %v", err)
	}
	if len(matrix.Cases) == 0 {
		t.Fatal("reject matrix has no cases")
	}

	for _, testCase := range matrix.Cases {
		t.Run(testCase.Name, func(t *testing.T) {
			_, _, err := validateRules(testCase.Rules)
			if CodeOf(err) != CodeMalformed {
				t.Fatalf("code = %q, want %q (err %v)", CodeOf(err), CodeMalformed, err)
			}
			if !strings.Contains(err.Error(), "project-code") {
				t.Fatalf("error should name the rule: %v", err)
			}
		})
	}
}
