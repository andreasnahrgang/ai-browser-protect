package rules

import (
	"fmt"
	"strings"
	"testing"
)

func testRule(id int, pattern, entity, replacement string, priority int) Rule {
	return Rule{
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

func TestValidateBundleAcceptsValidRulesAndCountsDisabled(t *testing.T) {
	disabled := testRule(2, "INC\\d{7}", "TICKET_ID", "ANON_TICKET_$1", 150)
	disabled.Enabled = false

	validation := ValidateBundle(Bundle{
		SchemaVersion: 2,
		Rules: []Rule{
			testRule(1, "PRJ-[A-Z]{3}-\\d{4}", "PROJECT_CODE", "ANON_PROJECT_$1", 150),
			disabled,
		},
	})

	if len(validation.Errors) != 0 {
		t.Fatalf("unexpected errors: %v", validation.Errors)
	}
	if validation.SchemaVersion != 2 {
		t.Fatalf("schemaVersion=%d, want 2", validation.SchemaVersion)
	}
	if len(validation.Enabled) != 1 || validation.Disabled != 1 {
		t.Fatalf("enabled=%d disabled=%d, want 1/1", len(validation.Enabled), validation.Disabled)
	}
}

func TestValidateBundleMigratesLegacySchema(t *testing.T) {
	for _, version := range []int{0, 1} {
		validation := ValidateBundle(Bundle{
			SchemaVersion: version,
			Rules:         []Rule{testRule(1, "PRJ-[A-Z]{3}", "PROJECT_CODE", "ANON_$1", 150)},
		})
		if len(validation.Errors) != 0 {
			t.Fatalf("version %d: unexpected errors: %v", version, validation.Errors)
		}
		if validation.SchemaVersion != 2 {
			t.Fatalf("version %d: schemaVersion=%d, want 2", version, validation.SchemaVersion)
		}
	}
}

func TestValidateBundleRejectsUnknownSchema(t *testing.T) {
	validation := ValidateBundle(Bundle{SchemaVersion: 3})
	if len(validation.Errors) == 0 || !strings.Contains(validation.Errors[0], "schemaVersion 3") {
		t.Fatalf("expected schemaVersion error, got %v", validation.Errors)
	}
}

func TestValidateBundleRejectsDuplicateID(t *testing.T) {
	rule := testRule(1, "PRJ-[A-Z]{3}", "PROJECT_CODE", "ANON_$1", 150)
	validation := ValidateBundle(Bundle{SchemaVersion: 2, Rules: []Rule{rule, rule}})
	if len(validation.Errors) == 0 || !strings.Contains(strings.Join(validation.Errors, " "), "duplicated") {
		t.Fatalf("expected duplicate error, got %v", validation.Errors)
	}
}

func TestValidateBundleRejectsDuplicateDetectionKey(t *testing.T) {
	validation := ValidateBundle(Bundle{SchemaVersion: 2, Rules: []Rule{
		testRule(1, "PRJ-[A-Z]{3}", "PROJECT_CODE", "ANON_$1", 150),
		testRule(2, "PRJ-[A-Z]{3}", "PROJECT_CODE", "OTHER_$1", 160),
	}})
	if len(validation.Errors) == 0 || !strings.Contains(strings.Join(validation.Errors, " "), "share a pattern") {
		t.Fatalf("expected duplicate detection key error, got %v", validation.Errors)
	}
}

func TestValidateBundleRejectsInvalidRulesEvenWhenDisabled(t *testing.T) {
	broken := testRule(1, "(", "PROJECT_CODE", "ANON_$1", 150)
	broken.Enabled = false
	validation := ValidateBundle(Bundle{SchemaVersion: 2, Rules: []Rule{broken}})
	if len(validation.Errors) == 0 {
		t.Fatal("expected an invalid pattern error")
	}
}

func TestValidateBundleRejectsTooManyRules(t *testing.T) {
	bundle := Bundle{SchemaVersion: 2, Rules: make([]Rule, MaxRules+1)}
	validation := ValidateBundle(bundle)
	if len(validation.Errors) == 0 || !strings.Contains(validation.Errors[0], "limit is") {
		t.Fatalf("expected rule-limit error, got %v", validation.Errors)
	}
}

func TestValidateRuleChecksMetadataAndEnums(t *testing.T) {
	cases := map[string]Rule{
		"entity":      testRule(1, "PRJ-[A-Z]{3}", "NOPE", "ANON_$1", 150),
		"priority":    testRule(2, "PRJ-[A-Z]{3}", "PROJECT_CODE", "ANON_$1", 5),
		"source":      {ID: "00000000-0000-4000-8000-000000000003", Pattern: "x", EntityType: "PROJECT_CODE", ReplacementTemplate: "y", Priority: 150, Source: "other", Version: 1},
		"version":     {ID: "00000000-0000-4000-8000-000000000004", Pattern: "PRJ-[A-Z]{3}", EntityType: "PROJECT_CODE", ReplacementTemplate: "ANON_$1", Priority: 150, Source: "intune", Version: 0},
		"description": {ID: "00000000-0000-4000-8000-000000000005", Pattern: "x", EntityType: "PROJECT_CODE", ReplacementTemplate: "y", Priority: 150, Source: "intune", Version: 1, Description: strings.Repeat("a", 501)},
		"tags":        {ID: "00000000-0000-4000-8000-000000000006", Pattern: "x", EntityType: "PROJECT_CODE", ReplacementTemplate: "y", Priority: 150, Source: "intune", Version: 1, Tags: []string{strings.Repeat("a", 65)}},
		"severity":    {ID: "00000000-0000-4000-8000-000000000007", Pattern: "PRJ-[A-Z]{3}", EntityType: "PROJECT_CODE", ReplacementTemplate: "ANON_$1", Priority: 150, Source: "intune", Version: 1, Severity: "critical"},
	}
	for name, rule := range cases {
		if err := ValidateRule(rule); err == nil {
			t.Fatalf("%s: expected an error", name)
		}
	}
}

func TestValidatePackRuleChecksTheSharedFields(t *testing.T) {
	base := func() Rule {
		return Rule{
			ID:                  "project-code",
			Pattern:             `PRJ-[A-Z]{3}`,
			EntityType:          "PROJECT_CODE",
			ReplacementTemplate: "ANON_$1",
			Priority:            150,
		}
	}
	cases := map[string]func(*Rule){
		"empty id":                 func(r *Rule) { r.ID = "" },
		"id with uppercase":        func(r *Rule) { r.ID = "Project-Code" },
		"id with a leading hyphen": func(r *Rule) { r.ID = "-project" },
		"empty pattern":            func(r *Rule) { r.Pattern = "" },
		"invalid pattern":          func(r *Rule) { r.Pattern = "PRJ-(" },
		"entity type":              func(r *Rule) { r.EntityType = "NOPE" },
		"empty template":           func(r *Rule) { r.ReplacementTemplate = "" },
		"priority":                 func(r *Rule) { r.Priority = 99 },
		"severity":                 func(r *Rule) { r.Severity = "critical" },
	}
	for name, mutate := range cases {
		rule := base()
		mutate(&rule)
		if err := ValidatePackRule(rule); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
	if err := ValidatePackRule(base()); err != nil {
		t.Fatalf("valid pack rule rejected: %v", err)
	}
}

func TestValidateRuleAcceptsSeverityLevels(t *testing.T) {
	for _, severity := range []string{"", "high", "medium", "low"} {
		rule := testRule(1, "PRJ-[A-Z]{3}", "PROJECT_CODE", "ANON_$1", 150)
		rule.Severity = severity
		if err := ValidateRule(rule); err != nil {
			t.Errorf("severity %q rejected: %v", severity, err)
		}
	}
}

func TestValidateRuleChecksContextAndAllowlistBounds(t *testing.T) {
	base := func() Rule {
		return Rule{
			ID:                  "00000000-0000-4000-8000-000000000001",
			Pattern:             "PRJ-[A-Z]{3}",
			EntityType:          "PROJECT_CODE",
			ReplacementTemplate: "ANON_$1",
			Priority:            150,
			Enabled:             true,
			Source:              "intune",
			Version:             1,
		}
	}
	mutate := map[string]func(*Rule){
		"context window 0":         func(r *Rule) { r.Context = &RuleContext{Keywords: []string{"project"}, Window: 0} },
		"context window too wide":  func(r *Rule) { r.Context = &RuleContext{Keywords: []string{"project"}, Window: MaxContextWindow + 1} },
		"context without keywords": func(r *Rule) { r.Context = &RuleContext{Window: 40} },
		"context empty keyword":    func(r *Rule) { r.Context = &RuleContext{Keywords: []string{""}, Window: 40} },
		"allowlist empty entry":    func(r *Rule) { r.Allowlist = []string{""} },
		"allowlist entry too long": func(r *Rule) { r.Allowlist = []string{strings.Repeat("a", MaxAllowlistEntryLength+1)} },
		"displayLabel too long":    func(r *Rule) { r.DisplayLabel = strings.Repeat("a", MaxDisplayLabelLength+1) },
	}
	for name, apply := range mutate {
		rule := base()
		apply(&rule)
		if err := ValidateRule(rule); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
	rule := base()
	rule.DisplayLabel = "Project code"
	rule.Context = &RuleContext{Keywords: []string{"project"}, Window: 40}
	rule.Allowlist = []string{"PRJ-PUBLIC"}
	if err := ValidateRule(rule); err != nil {
		t.Fatalf("valid display label, context and allowlist rejected: %v", err)
	}
}
