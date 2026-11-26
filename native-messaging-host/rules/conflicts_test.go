package rules

import "testing"

func conflictRule(id int, pattern, entity, replacement string, priority int) Rule {
	return testRule(id, pattern, entity, replacement, priority)
}

func TestDetectConflictsRejectsSamePriorityDifferentOutput(t *testing.T) {
	conflicts, stats := DetectConflicts([]Rule{
		conflictRule(1, "PRJ-[A-Z]{3}", "PROJECT_CODE", "ANON_PROJECT_$1", 150),
		conflictRule(2, "[A-Z]{3}-\\d{4}", "TICKET_ID", "ANON_TICKET_$1", 150),
	}, []CorpusText{{Name: "sample.txt", Text: "see PRJ-ABC-1234"}}, 10)

	if stats.Matches != 2 {
		t.Fatalf("matches=%d, want 2", stats.Matches)
	}
	if len(conflicts) != 1 || conflicts[0].Severity != "error" {
		t.Fatalf("conflicts=%v, want one error", conflicts)
	}
	if conflicts[0].Kind != "overlap-conflict" {
		t.Fatalf("kind=%s, want overlap-conflict", conflicts[0].Kind)
	}
}

func TestDetectConflictsWarnsOnDuplicateCoverage(t *testing.T) {
	conflicts, _ := DetectConflicts([]Rule{
		conflictRule(1, "PRJ-[A-Z]{3}", "PROJECT_CODE", "ANON_$1", 150),
		conflictRule(2, "PRJ-.{3}", "PROJECT_CODE", "ANON_$1", 150),
	}, []CorpusText{{Name: "sample.txt", Text: "PRJ-ABC"}}, 10)

	if len(conflicts) != 1 || conflicts[0].Severity != "warning" {
		t.Fatalf("conflicts=%v, want one warning", conflicts)
	}
	if conflicts[0].Kind != "overlap-duplicate" {
		t.Fatalf("kind=%s, want overlap-duplicate", conflicts[0].Kind)
	}
}

func TestDetectConflictsWarnsOnPriorityOverride(t *testing.T) {
	conflicts, _ := DetectConflicts([]Rule{
		conflictRule(1, "PRJ-[A-Z]{3}", "PROJECT_CODE", "ANON_PROJECT_$1", 150),
		conflictRule(2, "[A-Z]{3}-\\d{4}", "TICKET_ID", "ANON_TICKET_$1", 200),
	}, []CorpusText{{Name: "sample.txt", Text: "PRJ-ABC-1234"}}, 10)

	if len(conflicts) != 1 || conflicts[0].Severity != "warning" {
		t.Fatalf("conflicts=%v, want one priority warning", conflicts)
	}
	if conflicts[0].Kind != "overlap-priority" {
		t.Fatalf("kind=%s, want overlap-priority", conflicts[0].Kind)
	}
}

func TestDetectConflictsIgnoresSeparateMatches(t *testing.T) {
	conflicts, stats := DetectConflicts([]Rule{
		conflictRule(1, "PRJ-[A-Z]{3}", "PROJECT_CODE", "ANON_$1", 150),
		conflictRule(2, "INC\\d{7}", "TICKET_ID", "ANON_$1", 150),
	}, []CorpusText{{Name: "sample.txt", Text: "PRJ-ABC and INC0012345"}}, 10)

	if stats.Matches != 2 {
		t.Fatalf("matches=%d, want 2", stats.Matches)
	}
	if len(conflicts) != 0 {
		t.Fatalf("conflicts=%v, want none", conflicts)
	}
}

func TestDetectConflictsCapsReports(t *testing.T) {
	conflicts, _ := DetectConflicts([]Rule{
		conflictRule(1, "[A-Z]{3}", "PROJECT_CODE", "A_$1", 150),
		conflictRule(2, "[A-Z]{4}", "TICKET_ID", "B_$1", 150),
		conflictRule(3, "[A-Z]{5}", "INTERNAL_REF", "C_$1", 150),
	}, []CorpusText{{Name: "sample.txt", Text: "ABCDEFG"}}, 1)

	if len(conflicts) != 1 {
		t.Fatalf("conflicts=%d, want 1", len(conflicts))
	}
}
