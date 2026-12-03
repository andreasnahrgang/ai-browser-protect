package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"io"

	"privacyguardrail/native-messaging-host/packs"
)

// verifySummary is the machine-readable result of a -verify run. Operators
// pipe it into deployment scripts; the exit code carries the verdict.
type verifySummary struct {
	PackPath       string `json:"packPath"`
	PackID         string `json:"packId,omitempty"`
	PackVersion    string `json:"packVersion,omitempty"`
	Publisher      string `json:"publisher,omitempty"`
	TenantID       string `json:"tenantId,omitempty"`
	MinExtVersion  string `json:"minExtensionVersion,omitempty"`
	SchemaVersion  int    `json:"schemaVersion,omitempty"`
	Rules          int    `json:"rules"`
	Disabled       int    `json:"disabled"`
	KeyID          string `json:"keyId,omitempty"`
	SignatureState string `json:"signatureState,omitempty"`
	Hash           string `json:"hash,omitempty"`
	HostVersion    string `json:"hostVersion"`
	TrustRootDir   string `json:"trustRootDir"`
	Valid          bool   `json:"valid"`
	Error          string `json:"error,omitempty"`
}

// runVerify implements `CompanySecretsHost.exe -verify <pack> [-keys <dir>]`.
//
// It exists so an operator can verify a staged package before a rollout: the
// same load, trust-root, and revocation checks the GET_RULES path performs,
// printed as JSON, with the verdict in the exit code. With -keys it verifies
// against a bundled trust root (the offline bundle carries one), without it
// against the installed trust root.
// shortcut: verifies the pack pair and trust root, not the registry, the
// native messaging manifest, or the extension state; those stay with
// install.ps1 and the options page.
func runVerify(args []string, out io.Writer) int {
	flags := flag.NewFlagSet("verify", flag.ContinueOnError)
	flags.SetOutput(out)
	keysDir := flags.String("keys", "", "trust root directory (default: the installed trust root)")
	if err := flags.Parse(args); err != nil {
		return 2
	}
	rest := flags.Args()
	if len(rest) != 1 {
		fmt.Fprintln(out, "usage: CompanySecretsHost.exe -verify <pack-path> [-keys <trust-root-dir>]")
		return 2
	}

	packPath := rest[0]
	trustDir := *keysDir
	if trustDir == "" {
		trustDir = resolveTrustRootDir()
	}

	summary := verifySummary{
		PackPath:     packPath,
		HostVersion:  hostVersion,
		TrustRootDir: trustDir,
	}

	trustRoot, err := packs.LoadTrustRoot(trustDir)
	if err == nil {
		var revocations packs.Revocations
		revocations, err = packs.LoadRevocations(trustDir)
		if err == nil {
			var loaded packs.Loaded
			loaded, err = packs.Load(packPath, trustRoot, revocations)
			if err == nil {
				summary.PackID = loaded.Meta.PackID
				summary.PackVersion = loaded.Meta.PackVersion
				summary.Publisher = loaded.Meta.Publisher
				summary.TenantID = loaded.Meta.TenantID
				summary.MinExtVersion = loaded.Meta.MinExtensionVersion
				summary.SchemaVersion = packs.SchemaVersion
				summary.Rules = loaded.Enabled
				summary.Disabled = loaded.Disabled
				summary.KeyID = loaded.SignatureKeyID
				summary.SignatureState = string(loaded.SignatureState)
				summary.Hash = loaded.Hash
				summary.Valid = true
			}
		}
	}

	if err != nil {
		if code := packs.CodeOf(err); code != "" {
			summary.Error = fmt.Sprintf("%s: %s", code, err.Error())
		} else {
			summary.Error = err.Error()
		}
	}

	encoded, encodeErr := json.MarshalIndent(summary, "", "  ")
	if encodeErr != nil {
		fmt.Fprintf(out, "verify: summary cannot be encoded: %v\n", encodeErr)
		return 1
	}
	fmt.Fprintln(out, string(encoded))

	if !summary.Valid {
		return 1
	}
	return 0
}
