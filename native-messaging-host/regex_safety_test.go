package main

import (
	"regexp"
	"strings"
	"testing"
	"time"
)

func TestRE2CorpusIsLinear(t *testing.T) {
	text := strings.Repeat("a", 50_000) + "!"
	for _, pattern := range []string{`(a+)+$`, `(a|aa)+$`, `(.*a){20}`, `^(a+)+$`} {
		compiled, err := regexp.Compile(pattern)
		if err != nil {
			continue
		}
		started := time.Now()
		_ = compiled.MatchString(text)
		if elapsed := time.Since(started); elapsed > 500*time.Millisecond {
			t.Fatalf("pattern %q took %s", pattern, elapsed)
		}
	}
}

func TestRE2RejectsBacktrackingOnlySyntax(t *testing.T) {
	for _, pattern := range []string{`(?=a)`, `(?!a)`, `(?<=a)`, `(?<!a)`, `(a)\1`} {
		if _, err := regexp.Compile(pattern); err == nil {
			t.Fatalf("expected RE2 to reject %q", pattern)
		}
	}
}

func TestRulePatternLengthLimit(t *testing.T) {
	rule := CompanySecretRule{
		ID:                  "550e8400-e29b-41d4-a716-446655440000",
		Pattern:             strings.Repeat("a", maxPatternLength+1),
		EntityType:          "CUSTOM_SECRET",
		ReplacementTemplate: "X",
		Priority:            150,
		Enabled:             true,
		Source:              "intune",
		Version:             1,
	}
	if err := validateRule(rule); err == nil {
		t.Fatal("expected an oversized pattern to be rejected")
	}
}
