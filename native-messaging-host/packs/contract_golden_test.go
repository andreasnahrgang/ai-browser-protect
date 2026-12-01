package packs

import "testing"

// Golden: the pack pattern cap is deliberately stricter than the legacy
// bundle cap (rules.MaxPatternLength = 2048). Both contracts are documented
// in docs/security/regex-safety.md; the bundle goldens live in
// rules/contract_golden_test.go plus the TS and Rust mirrors named there.
func TestPackPatternCapGoldenMatchesDocumentedLimit(t *testing.T) {
	if MaxPackPatternLength != 512 {
		t.Errorf("MaxPackPatternLength = %d, want 512", MaxPackPatternLength)
	}
}
