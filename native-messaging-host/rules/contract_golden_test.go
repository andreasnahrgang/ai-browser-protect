package rules

import "testing"

// Golden: the cross-language rule contract documented in
// docs/security/regex-safety.md. TypeScript (src/shared/regex-safety.ts,
// src/shared/company-rule-bundle.ts) and Rust (crate/src/
// regex_recognizers.rs) hold the same values; change them together, or the
// contract drifts silently between the authoring gates and the matcher.
func TestBundleContractGoldenMatchesDocumentedLimits(t *testing.T) {
	if MaxRules != 5000 {
		t.Errorf("MaxRules = %d, want 5000", MaxRules)
	}
	if MaxPatternLength != 2048 {
		t.Errorf("MaxPatternLength = %d, want 2048", MaxPatternLength)
	}
	if MaxTemplateLength != 256 {
		t.Errorf("MaxTemplateLength = %d, want 256", MaxTemplateLength)
	}
	if MaxIDLength != 64 {
		t.Errorf("MaxIDLength = %d, want 64", MaxIDLength)
	}
}

func TestCompanyEntityTypesGoldenMatchesContract(t *testing.T) {
	want := map[string]bool{
		"PROJECT_CODE":  true,
		"TICKET_ID":     true,
		"INTERNAL_REF":  true,
		"CUSTOM_SECRET": true,
	}
	if len(entityTypes) != len(want) {
		t.Errorf("entityTypes has %d entries, want %d", len(entityTypes), len(want))
	}
	for key := range want {
		if !entityTypes[key] {
			t.Errorf("entityTypes is missing %s", key)
		}
	}
	for key := range entityTypes {
		if !want[key] {
			t.Errorf("entityTypes has unexpected entry %s", key)
		}
	}
}
