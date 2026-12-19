package main

import (
	"fmt"
	"os"

	"privacyguardrail/native-messaging-host/packs"
)

// packDirOverride lets tests and the CLI point at a different packs directory.
var packDirOverride = ""

// trustRootDirOverride lets tests point at a different trust root.
var trustRootDirOverride = ""

// resolvePackDir is the directory holding the tenant packs.
func resolvePackDir() string {
	if packDirOverride != "" {
		return packDirOverride
	}
	if fromEnv := os.Getenv("PG_PACKS_PATH"); fromEnv != "" {
		return fromEnv
	}
	return packs.PacksDir()
}

// resolveTrustRootDir is the directory holding the trusted public keys.
func resolveTrustRootDir() string {
	if trustRootDirOverride != "" {
		return trustRootDirOverride
	}
	if fromEnv := os.Getenv("PG_TRUSTED_KEYS_PATH"); fromEnv != "" {
		return fromEnv
	}
	return packs.TrustRootDir()
}

// loadActivePack reads the pack the tenant runs, if there is one.
//
// It returns an empty path when no pack is active. That is not an error: the
// caller falls back to the legacy rules file. A pack that exists but does not
// verify IS an error — the tenant's rules are then unknown, and the host must
// say so rather than serve something else.
func loadActivePack() (packs.Loaded, string, error) {
	packPath, err := packs.ResolveActivePack(resolvePackDir())
	if err != nil {
		return packs.Loaded{}, "", err
	}
	if packPath == "" {
		return packs.Loaded{}, "", nil
	}

	trustRoot, err := packs.LoadTrustRoot(resolveTrustRootDir())
	if err != nil {
		return packs.Loaded{}, packPath, err
	}
	revocations, err := packs.LoadRevocations(resolveTrustRootDir())
	if err != nil {
		return packs.Loaded{}, packPath, err
	}
	loaded, err := packs.Load(packPath, trustRoot, revocations)
	if err != nil {
		return packs.Loaded{}, packPath, err
	}
	return loaded, packPath, nil
}

// packResponse builds the response for a verified pack.
//
// The pack's rules travel in the same fields the legacy rules file uses, so
// the extension needs one code path. The pack's own identity travels in the
// pack fields, so the popup can name the pack the tenant runs.
func packResponse(loaded packs.Loaded) Response {
	bundle := loaded.ToBundle()
	return Response{
		ProtocolVersion:         protocolVersion,
		Success:                 true,
		Rules:                   bundle.Rules,
		RulesHash:               loaded.Hash,
		RulesKeyID:              loaded.SignatureKeyID,
		SignatureValid:          loaded.SignatureState == packs.StateVerified,
		SignatureRequired:       true,
		RulesLoaded:             true,
		RulesCount:              len(bundle.Rules),
		RulesSkipped:            loaded.Disabled,
		SchemaVersion:           packs.SchemaVersion,
		HostVersion:             hostVersion,
		PackID:                  loaded.Meta.PackID,
		PackVersion:             loaded.Meta.PackVersion,
		PackPublisher:           loaded.Meta.Publisher,
		PackTenantID:            loaded.Meta.TenantID,
		PackSignatureState:      string(loaded.SignatureState),
		PackMinExtensionVersion: loaded.Meta.MinExtensionVersion,
	}
}

// healthFromPack reports health from the verified pack, mirroring packResponse
// field for field so HEALTH and GET_RULES agree on the active rule source.
func healthFromPack(loaded packs.Loaded) Response {
	bundle := loaded.ToBundle()
	return Response{
		ProtocolVersion:   protocolVersion,
		Success:           true,
		HostVersion:       hostVersion,
		RulesLoaded:       true,
		RulesCount:        len(bundle.Rules),
		RulesSkipped:      loaded.Disabled,
		SchemaVersion:     packs.SchemaVersion,
		SignatureValid:    loaded.SignatureState == packs.StateVerified,
		SignatureRequired: true,
		RulesKeyID:        loaded.SignatureKeyID,
	}
}

// packFailure describes why a pack was not served.
func packFailure(err error) string {
	if code := packs.CodeOf(err); code != "" {
		return fmt.Sprintf("%s: %s", code, err.Error())
	}
	return err.Error()
}
