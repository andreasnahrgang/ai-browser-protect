// Package rules contains the company-rule contract shared by the native host
// and the rule-validation CLI.
package rules

import (
	"encoding/json"
	"fmt"
	"regexp"
)

const (
	// MaxRules is the maximum number of rules in one bundle.
	MaxRules = 5000
	// MaxPatternLength is the maximum pattern length in bytes.
	MaxPatternLength = 2048
	// MaxTemplateLength is the maximum replacement-template length.
	MaxTemplateLength = 256
	// MaxIDLength is the maximum rule ID length.
	MaxIDLength = 64
	// Context and allowlist bounds mirror the pack JSON schema; see
	// packs/schema/company-secrets.schema.json.
	MaxContextKeywords      = 32
	MaxContextKeywordLength = 64
	MaxContextWindow        = 2000
	MaxAllowlistEntries     = 100
	MaxAllowlistEntryLength = 256
	// MaxDisplayLabelLength is the maximum authoring display label length.
	MaxDisplayLabelLength = 80
)

// Rule mirrors the extension's company-rule contract.
type Rule struct {
	ID                  string   `json:"id"`
	Pattern             string   `json:"pattern"`
	EntityType          string   `json:"entityType"`
	ReplacementTemplate string   `json:"replacementTemplate"`
	Priority            int      `json:"priority"`
	Enabled             bool     `json:"enabled"`
	Source              string   `json:"source"`
	LastSynced          int64    `json:"lastSynced,omitempty"`
	Version             int      `json:"version"`
	Description         string   `json:"description,omitempty"`
	Tags                []string `json:"tags,omitempty"`
	CustomEntityType    string   `json:"customEntityType,omitempty"`
	// DisplayLabel is an authoring label rendered by the extension; display only.
	DisplayLabel string `json:"displayLabel,omitempty"`
	// Severity is authoring metadata for triage. It never takes part in
	// matching, so an unknown value is rejected rather than guessed at.
	Severity string `json:"severity,omitempty"`
	// Context narrows a rule: a match only counts when at least one keyword
	// appears within Window characters of it. Allowlist suppresses a match
	// whose exact text is listed. Both are enforced by builds 0.6.0+.
	Context   *RuleContext `json:"context,omitempty"`
	Allowlist []string     `json:"allowlist,omitempty"`
}

// RuleContext narrows a rule to the words that must accompany a match.
type RuleContext struct {
	Keywords []string `json:"keywords"`
	Window   int      `json:"window"`
}

// Bundle is the on-disk rule bundle. SchemaVersion 0 and 1 are treated as the
// legacy schema and migrated in memory.
type Bundle struct {
	SchemaVersion int    `json:"schemaVersion,omitempty"`
	Rules         []Rule `json:"rules"`
}

// Validation is the strict authoring view of a bundle.
type Validation struct {
	SchemaVersion int
	Errors        []string
	Enabled       []Rule
	Disabled      int
}

// IDStyle selects the identifier form a rule contract requires.
type IDStyle int

const (
	// IDUUID is a legacy managed-policy rule.
	IDUUID IDStyle = iota
	// IDSlug is a pack rule: lowercase, unique within the pack.
	IDSlug
)

var (
	uuidPattern = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)
	slugPattern = regexp.MustCompile(`^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$`)
	entityTypes = map[string]bool{
		"PROJECT_CODE": true, "TICKET_ID": true, "INTERNAL_REF": true, "CUSTOM_SECRET": true,
	}
	severityLevels           = map[string]bool{"high": true, "medium": true, "low": true}
	customEntityTypePattern  = regexp.MustCompile(`^[A-Z][A-Z0-9_]{1,31}$`)
	customEntityTypeReserved = map[string]bool{
		"PERSON": true, "EMAIL": true, "PHONE": true, "CREDIT_CARD": true,
		"SSN": true, "IBAN": true, "IP_ADDRESS": true, "LOCATION": true,
		"ORGANIZATION": true, "ADDRESS": true, "URL": true, "USERNAME": true,
		"PASSWORD": true, "BANK_ACCOUNT": true, "DATE": true, "MISC": true,
		"PROJECT_CODE": true, "TICKET_ID": true, "INTERNAL_REF": true, "CUSTOM_SECRET": true,
	}
)

// ValidSeverity reports whether severity is a known level. Severity is
// optional metadata, so the empty string is valid.
func ValidSeverity(severity string) bool {
	return severity == "" || severityLevels[severity]
}

// Parse decodes a bundle without validating it.
func Parse(data []byte) (Bundle, error) {
	var bundle Bundle
	if err := json.Unmarshal(data, &bundle); err != nil {
		return bundle, fmt.Errorf("parse rules: %w", err)
	}
	return bundle, nil
}

// ValidateRule checks one legacy bundle rule. Disabled rules are checked too,
// so enabling a rule later cannot surface a latent error.
func ValidateRule(rule Rule) error {
	if err := validateFields(rule, IDUUID); err != nil {
		return err
	}
	if rule.Source != "intune" {
		return fmt.Errorf("rule %s source %q is not intune", rule.ID, rule.Source)
	}
	if rule.Version < 1 {
		return fmt.Errorf("rule %s version must be at least 1", rule.ID)
	}
	return nil
}

// ValidatePackRule checks one pack rule against the fields it shares with the
// legacy bundle. A pack rule has a slug ID and no source or revision; the pack
// layer adds the name and duplicate checks.
func ValidatePackRule(rule Rule) error {
	return validateFields(rule, IDSlug)
}

func validateFields(rule Rule, style IDStyle) error {
	switch style {
	case IDUUID:
		if rule.ID == "" || len(rule.ID) > MaxIDLength || !uuidPattern.MatchString(rule.ID) {
			return fmt.Errorf("rule id %q is not a UUID", rule.ID)
		}
	case IDSlug:
		if rule.ID == "" || len(rule.ID) > MaxIDLength || !slugPattern.MatchString(rule.ID) {
			return fmt.Errorf("rule id %q is not a slug", rule.ID)
		}
	default:
		return fmt.Errorf("unknown rule id style %d", style)
	}
	if rule.Pattern == "" || len(rule.Pattern) > MaxPatternLength {
		return fmt.Errorf("rule %s pattern length is outside 1..%d", rule.ID, MaxPatternLength)
	}
	if _, err := regexp.Compile(rule.Pattern); err != nil {
		return fmt.Errorf("rule %s pattern is not a valid RE2 pattern", rule.ID)
	}
	if !entityTypes[rule.EntityType] {
		return fmt.Errorf("rule %s has unsupported entityType %q", rule.ID, rule.EntityType)
	}
	if rule.ReplacementTemplate == "" || len(rule.ReplacementTemplate) > MaxTemplateLength {
		return fmt.Errorf("rule %s replacementTemplate length is outside 1..%d", rule.ID, MaxTemplateLength)
	}
	if rule.Priority < 100 || rule.Priority > 200 {
		return fmt.Errorf("rule %s priority %d is outside 100..200", rule.ID, rule.Priority)
	}
	if len(rule.Description) > 500 {
		return fmt.Errorf("rule %s description exceeds 500 characters", rule.ID)
	}
	if len(rule.Tags) > 20 {
		return fmt.Errorf("rule %s has more than 20 tags", rule.ID)
	}
	for _, tag := range rule.Tags {
		if len(tag) > 64 {
			return fmt.Errorf("rule %s tag exceeds 64 characters", rule.ID)
		}
	}
	if rule.CustomEntityType != "" {
		if rule.EntityType != "CUSTOM_SECRET" {
			return fmt.Errorf("rule %s customEntityType requires entityType CUSTOM_SECRET", rule.ID)
		}
		if !customEntityTypePattern.MatchString(rule.CustomEntityType) || customEntityTypeReserved[rule.CustomEntityType] {
			return fmt.Errorf("rule %s customEntityType is invalid", rule.ID)
		}
	}
	if !ValidSeverity(rule.Severity) {
		return fmt.Errorf("rule %s severity %q is not high, medium, or low", rule.ID, rule.Severity)
	}
	if rule.Context != nil {
		if len(rule.Context.Keywords) == 0 || len(rule.Context.Keywords) > MaxContextKeywords {
			return fmt.Errorf("rule %s context must carry 1..%d keywords", rule.ID, MaxContextKeywords)
		}
		for _, keyword := range rule.Context.Keywords {
			if keyword == "" || len(keyword) > MaxContextKeywordLength {
				return fmt.Errorf("rule %s context keyword length is outside 1..%d", rule.ID, MaxContextKeywordLength)
			}
		}
		if rule.Context.Window < 1 || rule.Context.Window > MaxContextWindow {
			return fmt.Errorf("rule %s context window is outside 1..%d", rule.ID, MaxContextWindow)
		}
	}
	if rule.DisplayLabel != "" && len(rule.DisplayLabel) > MaxDisplayLabelLength {
		return fmt.Errorf("rule %s displayLabel length is outside 1..%d", rule.ID, MaxDisplayLabelLength)
	}
	if len(rule.Allowlist) > MaxAllowlistEntries {
		return fmt.Errorf("rule %s has more than %d allowlist entries", rule.ID, MaxAllowlistEntries)
	}
	for _, entry := range rule.Allowlist {
		if entry == "" || len(entry) > MaxAllowlistEntryLength {
			return fmt.Errorf("rule %s allowlist entry length is outside 1..%d", rule.ID, MaxAllowlistEntryLength)
		}
	}
	return nil
}

// ValidateBundle applies the whole-bundle contract: unknown schema versions,
// oversized bundles, duplicate IDs, duplicate detection keys, and any invalid
// rule reject the bundle. A disabled rule is valid and counted separately.
func ValidateBundle(bundle Bundle) Validation {
	validation := Validation{}

	switch bundle.SchemaVersion {
	case 0, 1, 2:
		validation.SchemaVersion = 2
	default:
		validation.Errors = append(validation.Errors,
			fmt.Sprintf("unsupported company rule schemaVersion %d", bundle.SchemaVersion))
		return validation
	}

	if len(bundle.Rules) > MaxRules {
		validation.Errors = append(validation.Errors,
			fmt.Sprintf("rules file contains %d rules, limit is %d", len(bundle.Rules), MaxRules))
		return validation
	}

	seenIDs := make(map[string]bool, len(bundle.Rules))
	seenKeys := make(map[string]string, len(bundle.Rules))

	for _, rule := range bundle.Rules {
		if rule.ID != "" {
			if seenIDs[rule.ID] {
				validation.Errors = append(validation.Errors,
					fmt.Sprintf("rule id %s is duplicated", rule.ID))
			}
			seenIDs[rule.ID] = true
		}

		if err := ValidateRule(rule); err != nil {
			validation.Errors = append(validation.Errors, err.Error())
			continue
		}

		key := rule.EntityType + "\x00" + rule.Pattern
		if previousID, ok := seenKeys[key]; ok {
			validation.Errors = append(validation.Errors,
				fmt.Sprintf("rules %s and %s share a pattern and entityType", previousID, rule.ID))
		} else {
			seenKeys[key] = rule.ID
		}

		if !rule.Enabled {
			validation.Disabled++
			continue
		}
		validation.Enabled = append(validation.Enabled, rule)
	}

	return validation
}
