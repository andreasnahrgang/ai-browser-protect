// Command validate-rules validates a company-rule bundle and runs a dry run
// against a synthetic corpus.
//
// Exit codes: 0 pass, 1 validation/conflict failure, 2 usage or I/O error.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strings"

	rules "privacyguardrail/native-messaging-host/rules"
)

type report struct {
	Input         string           `json:"input"`
	SchemaVersion int              `json:"schemaVersion"`
	Enabled       int              `json:"enabled"`
	Disabled      int              `json:"disabled"`
	Errors        []string         `json:"errors"`
	CorpusTexts   int              `json:"corpusTexts"`
	Matches       int              `json:"matches"`
	Conflicts     []rules.Conflict `json:"conflicts"`
	Result        string           `json:"result"`
}

func main() {
	os.Exit(run(os.Args[1:], os.Stdout, os.Stderr))
}

func run(args []string, stdout, stderr io.Writer) int {
	flags := flag.NewFlagSet("validate-rules", flag.ContinueOnError)
	flags.SetOutput(stderr)

	input := flags.String("in", "", "path to company-secrets.json")
	corpus := flags.String("corpus", "testdata/dry-run-corpus", "corpus file or directory of .txt files")
	asJSON := flags.Bool("json", false, "emit a JSON report")
	strict := flags.Bool("strict", false, "treat warnings as failures")
	maxConflicts := flags.Int("max-conflicts", 20, "maximum conflicts to report")

	if err := flags.Parse(args); err != nil {
		return 2
	}
	if *input == "" {
		fmt.Fprintln(stderr, "-in is required")
		flags.Usage()
		return 2
	}

	data, err := os.ReadFile(*input)
	if err != nil {
		fmt.Fprintf(stderr, "read %s: %v\n", *input, err)
		return 2
	}
	bundle, err := rules.Parse(data)
	if err != nil {
		fmt.Fprintf(stderr, "%v\n", err)
		return 1
	}
	validation := rules.ValidateBundle(bundle)

	result := report{
		Input:         *input,
		SchemaVersion: validation.SchemaVersion,
		Enabled:       len(validation.Enabled),
		Disabled:      validation.Disabled,
		Errors:        validation.Errors,
		Conflicts:     []rules.Conflict{},
	}

	if len(validation.Errors) == 0 {
		corpusTexts, err := loadCorpus(*corpus)
		if err != nil {
			fmt.Fprintf(stderr, "read corpus %s: %v\n", *corpus, err)
			return 2
		}
		conflicts, stats := rules.DetectConflicts(validation.Enabled, corpusTexts, *maxConflicts)
		result.CorpusTexts = stats.Texts
		result.Matches = stats.Matches
		result.Conflicts = conflicts
	}

	result.Result = "pass"
	if len(result.Errors) > 0 || hasErrorConflict(result.Conflicts) || (*strict && len(result.Conflicts) > 0) {
		result.Result = "fail"
	}

	if *asJSON {
		encoded, err := json.MarshalIndent(result, "", "  ")
		if err != nil {
			fmt.Fprintf(stderr, "encode report: %v\n", err)
			return 2
		}
		fmt.Fprintln(stdout, string(encoded))
	} else {
		writeText(stdout, result)
	}

	if result.Result == "fail" {
		return 1
	}
	return 0
}

func loadCorpus(path string) ([]rules.CorpusText, error) {
	info, err := os.Stat(path)
	if err != nil {
		return nil, err
	}
	if !info.IsDir() {
		return readCorpusFile(path)
	}

	entries, err := os.ReadDir(path)
	if err != nil {
		return nil, err
	}
	texts := make([]rules.CorpusText, 0, len(entries))
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(strings.ToLower(entry.Name()), ".txt") {
			continue
		}
		loaded, err := readCorpusFile(filepath.Join(path, entry.Name()))
		if err != nil {
			return nil, err
		}
		texts = append(texts, loaded...)
	}
	if len(texts) == 0 {
		return nil, fmt.Errorf("no .txt files found")
	}
	sort.Slice(texts, func(i, j int) bool { return texts[i].Name < texts[j].Name })
	return texts, nil
}

func readCorpusFile(path string) ([]rules.CorpusText, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	if len(data) > rules.MaxScanBytes {
		return nil, fmt.Errorf("%s exceeds %d bytes", path, rules.MaxScanBytes)
	}
	return []rules.CorpusText{{Name: filepath.Base(path), Text: string(data)}}, nil
}

func hasErrorConflict(conflicts []rules.Conflict) bool {
	for _, conflict := range conflicts {
		if conflict.Severity == "error" {
			return true
		}
	}
	return false
}

func writeText(out io.Writer, result report) {
	fmt.Fprintf(out, "Bundle: %s\n", result.Input)
	fmt.Fprintf(out, "Schema version: %d\n", result.SchemaVersion)
	fmt.Fprintf(out, "Rules: %d enabled, %d disabled\n", result.Enabled, result.Disabled)

	if len(result.Errors) > 0 {
		fmt.Fprintf(out, "Validation: FAIL (%d errors)\n", len(result.Errors))
		for _, message := range result.Errors {
			fmt.Fprintf(out, "  ERROR %s\n", message)
		}
	} else {
		fmt.Fprintln(out, "Validation: OK")
		fmt.Fprintf(out, "Corpus: %d texts, %d matches\n", result.CorpusTexts, result.Matches)
	}

	if len(result.Conflicts) == 0 {
		fmt.Fprintln(out, "Conflicts: none")
	} else {
		fmt.Fprintf(out, "Conflicts: %d\n", len(result.Conflicts))
		for _, conflict := range result.Conflicts {
			fmt.Fprintf(out, "  %s %s %s (%d..%d): %s\n",
				strings.ToUpper(conflict.Severity), conflict.Kind,
				strings.Join(conflict.RuleIDs, " / "), conflict.Start, conflict.End, conflict.Detail)
		}
	}

	if result.Result == "pass" {
		fmt.Fprintln(out, "Result: PASS")
	} else {
		fmt.Fprintln(out, "Result: FAIL")
	}
}
