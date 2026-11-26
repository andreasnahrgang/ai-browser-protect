package rules

import (
	"fmt"
	"regexp"
	"sort"
)

const (
	// MaxMatchesPerRule bounds the dry-run work per rule and text.
	MaxMatchesPerRule = 1000
	// MaxScanBytes skips oversized corpus texts, matching the runtime cap.
	MaxScanBytes = 1_000_000
)

// CorpusText is one synthetic text used for a dry run.
type CorpusText struct {
	Name string
	Text string
}

// Conflict is one overlap finding from the dry run. Matched text is never
// included; only rule IDs, positions, and fixed metadata.
type Conflict struct {
	Kind     string   `json:"kind"`
	Severity string   `json:"severity"`
	RuleIDs  []string `json:"ruleIds"`
	Corpus   string   `json:"corpus,omitempty"`
	Start    int      `json:"start"`
	End      int      `json:"end"`
	Detail   string   `json:"detail"`
}

// DryRun reports how much the detector actually saw.
type DryRun struct {
	Texts   int
	Matches int
}

type dryMatch struct {
	ruleIndex int
	start     int
	end       int
}

// DetectConflicts runs every enabled rule over the corpus and reports
// overlapping matches. Same-priority overlaps with different entity types or
// replacements are errors; the same output is a warning; different priorities
// are resolved deterministically by the matcher and are warnings.
func DetectConflicts(enabled []Rule, corpus []CorpusText, max int) ([]Conflict, DryRun) {
	if max <= 0 {
		max = 20
	}

	compiled := make([]*regexp.Regexp, len(enabled))
	for index, rule := range enabled {
		re, err := regexp.Compile(rule.Pattern)
		if err != nil {
			// ValidateBundle rejects this before DetectConflicts runs.
			continue
		}
		compiled[index] = re
	}

	stats := DryRun{Texts: len(corpus)}
	conflicts := make([]Conflict, 0)
	seen := make(map[string]bool)

	for _, text := range corpus {
		if len(text.Text) > MaxScanBytes {
			continue
		}

		matches := make([]dryMatch, 0)
		for index, re := range compiled {
			if re == nil {
				continue
			}
			for _, span := range re.FindAllStringIndex(text.Text, MaxMatchesPerRule) {
				matches = append(matches, dryMatch{ruleIndex: index, start: span[0], end: span[1]})
			}
		}
		stats.Matches += len(matches)

		sort.Slice(matches, func(i, j int) bool {
			if matches[i].start != matches[j].start {
				return matches[i].start < matches[j].start
			}
			return matches[i].end > matches[j].end
		})

		for i := 0; i < len(matches); i++ {
			for j := i + 1; j < len(matches); j++ {
				if matches[j].start >= matches[i].end {
					break
				}
				conflict, ok := overlapConflict(enabled, matches[i], matches[j], text.Name)
				if !ok {
					continue
				}
				key := conflict.Kind + "\x00" + conflict.RuleIDs[0] + "\x00" +
					conflict.RuleIDs[1] + "\x00" + conflict.Corpus
				if seen[key] {
					continue
				}
				seen[key] = true
				conflicts = append(conflicts, conflict)
				if len(conflicts) >= max {
					return conflicts, stats
				}
			}
		}
	}

	return conflicts, stats
}

func overlapConflict(enabled []Rule, a, b dryMatch, corpus string) (Conflict, bool) {
	if a.ruleIndex == b.ruleIndex {
		return Conflict{}, false
	}
	first, second := enabled[a.ruleIndex], enabled[b.ruleIndex]
	ruleIDs := []string{first.ID, second.ID}
	sort.Strings(ruleIDs)

	start := a.start
	if b.start > start {
		start = b.start
	}
	end := a.end
	if b.end < end {
		end = b.end
	}

	if first.Priority == second.Priority {
		if first.EntityType != second.EntityType || first.ReplacementTemplate != second.ReplacementTemplate {
			return Conflict{
				Kind:     "overlap-conflict",
				Severity: "error",
				RuleIDs:  ruleIDs,
				Corpus:   corpus,
				Start:    start,
				End:      end,
				Detail: fmt.Sprintf(
					"same priority %d but %s/%s and %s/%s overlap",
					first.Priority, first.EntityType, first.ReplacementTemplate,
					second.EntityType, second.ReplacementTemplate,
				),
			}, true
		}
		return Conflict{
			Kind:     "overlap-duplicate",
			Severity: "warning",
			RuleIDs:  ruleIDs,
			Corpus:   corpus,
			Start:    start,
			End:      end,
			Detail:   fmt.Sprintf("both rules produce %s at priority %d", first.EntityType, first.Priority),
		}, true
	}

	high, low := first, second
	if low.Priority > high.Priority {
		high, low = low, high
	}
	return Conflict{
		Kind:     "overlap-priority",
		Severity: "warning",
		RuleIDs:  ruleIDs,
		Corpus:   corpus,
		Start:    start,
		End:      end,
		Detail: fmt.Sprintf(
			"priority %d rule takes precedence over priority %d (%s vs %s)",
			high.Priority, low.Priority, high.EntityType, low.EntityType,
		),
	}, true
}
