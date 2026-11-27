package policy

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"
)

func validBundle() Bundle {
	now := time.Now().UnixMilli()
	return Bundle{
		SchemaVersion:   SchemaVersion,
		PolicyVersion:   3,
		IssuedAt:        now,
		ExpiresAt:       now + 24*60*60*1000,
		RollbackCounter: 2,
		Policy:          json.RawMessage(`{"enabled":true,"failClosed":true}`),
	}
}

func TestValidateAcceptsBundle(t *testing.T) {
	if err := Validate(validBundle(), time.Now()); err != nil {
		t.Fatalf("Validate: %v", err)
	}
}

func TestParseRejectsInvalidEnvelopes(t *testing.T) {
	cases := map[string]func(*Bundle){
		"schema":        func(b *Bundle) { b.SchemaVersion = 2 },
		"policyVersion": func(b *Bundle) { b.PolicyVersion = 0 },
		"issuedAt":      func(b *Bundle) { b.IssuedAt = 0 },
		"expiresAt":     func(b *Bundle) { b.ExpiresAt = b.IssuedAt },
		"expired":       func(b *Bundle) { b.ExpiresAt = time.Now().Add(-time.Hour).UnixMilli(); b.IssuedAt = b.ExpiresAt - 1000 },
		"counter":       func(b *Bundle) { b.RollbackCounter = -1 },
		"missingPolicy": func(b *Bundle) { b.Policy = nil },
		"arrayPolicy":   func(b *Bundle) { b.Policy = json.RawMessage(`[]`) },
	}
	for name, mutate := range cases {
		bundle := validBundle()
		mutate(&bundle)
		data, _ := json.Marshal(bundle)
		if _, err := Parse(data); err == nil {
			t.Fatalf("%s: expected an error", name)
		}
	}
}

func TestValidateRejectsOversizedPolicy(t *testing.T) {
	bundle := validBundle()
	bundle.Policy = json.RawMessage(fmt.Sprintf(`{"x":%q}`, strings.Repeat("a", MaxPolicyBytes)))
	if err := Validate(bundle, time.Now()); err == nil {
		t.Fatal("expected an oversized-policy error")
	}
}

func TestValidateRollback(t *testing.T) {
	bundle := validBundle()
	older := int64(3)
	if err := ValidateRollback(bundle, &older); err == nil {
		t.Fatal("expected a rollback error")
	}
	same := int64(2)
	if err := ValidateRollback(bundle, &same); err != nil {
		t.Fatalf("same counter: %v", err)
	}
	newer := int64(1)
	if err := ValidateRollback(bundle, &newer); err != nil {
		t.Fatalf("newer counter: %v", err)
	}
	if err := ValidateRollback(bundle, nil); err != nil {
		t.Fatalf("nil counter: %v", err)
	}
}
