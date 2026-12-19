package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"os"
	"path/filepath"
	"runtime/debug"
	"time"

	fleet "privacyguardrail/native-messaging-host/fleet"
	policy "privacyguardrail/native-messaging-host/policy"
	siem "privacyguardrail/native-messaging-host/siem"
)

// hostVersion is embedded at build time:
//
//	go build -ldflags "-X main.hostVersion=1.2.3"
var hostVersion = "dev"

// fleetStatusPathOverride lets tests redirect the status file. Empty means the
// per-user default.
var fleetStatusPathOverride = ""

// siemSpoolPathOverride lets tests redirect the SIEM spool file.
var siemSpoolPathOverride = ""

// siemHostConfigPathOverride lets tests redirect the host-local SIEM config
// (endpoint, auth token, cert/key/CA paths).
var siemHostConfigPathOverride = ""

// siemSend is the test hook for the transport; nil builds the real HTTPS
// sender from the host-local config.
var siemSend siem.Sender

func main() {
	// Operator path: `CompanySecretsHost.exe -verify <pack> [-keys <dir>]`
	// verifies a staged package before a rollout and exits. Chrome never
	// passes arguments; the first argument is the extension origin.
	if len(os.Args) > 1 && os.Args[1] == "-verify" {
		os.Exit(runVerify(os.Args[2:], os.Stdout))
	}

	logger := slog.New(slog.NewJSONHandler(os.Stderr, &slog.HandlerOptions{Level: slog.LevelInfo}))

	origin := ""
	if len(os.Args) > 1 {
		origin = os.Args[1]
	}
	logger.Info("host_started",
		"hostVersion", hostVersion,
		"protocolVersion", protocolVersion,
		"origin", origin,
	)

	reader := bufio.NewReader(os.Stdin)
	writer := bufio.NewWriter(os.Stdout)

	for {
		body, err := readMessage(reader)
		if err != nil {
			if errors.Is(err, io.EOF) {
				logger.Info("host_stopped")
				return
			}
			logger.Error("read_failed", "error", err)
			return
		}

		var request Request
		started := time.Now()
		var response Response
		if err := json.Unmarshal(body, &request); err != nil {
			response = failure("invalid JSON")
		} else {
			response = handleRequest(request, logger)
		}

		logger.Info("request",
			"type", request.Type,
			"success", response.Success,
			"durationMs", time.Since(started).Milliseconds(),
		)

		if err := writeMessage(writer, response); err != nil {
			logger.Error("write_failed", "error", err)
			return
		}
	}
}

func resolveFleetStatusPath() (string, error) {
	if fleetStatusPathOverride != "" {
		return fleetStatusPathOverride, nil
	}
	return fleet.DefaultPath()
}

// siemWireConfig is the forwarding configuration the extension passes with an
// AUDIT_BATCH. It carries only the opt-in and the auth mode (ADR 0021 §2, E4);
// endpoint, auth token, key material and certificate paths are host-local.
// Unknown fields are rejected: an injected endpoint or token is a tampering
// attempt (T50), not a silent override.
type siemWireConfig struct {
	Enabled  bool   `json:"enabled"`
	AuthMode string `json:"authMode,omitempty"`
}

// siemWireInvalid is the one message for a wire config that carries anything
// beyond the opt-in and the auth mode.
const siemWireInvalid = "siem config is invalid: only enabled and authMode are accepted (endpoint and authToken are host-local)"

// parseSiemWire accepts only enabled and authMode. An omitted block is the
// same as an empty one: forwarding stays off.
func parseSiemWire(raw json.RawMessage) (siemWireConfig, error) {
	var wire siemWireConfig
	if len(raw) == 0 {
		return wire, nil
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&wire); err != nil {
		return siemWireConfig{}, err
	}
	return wire, nil
}

// resolveSiemConfig merges the wire opt-in with the host-local custody
// configuration. Endpoint, token and certificate material never come from the
// request (ADR 0021 §2, T50).
func resolveSiemConfig(wire siemWireConfig) (siem.Config, error) {
	cfg := siem.DefaultConfig()
	cfg.Enabled = wire.Enabled
	cfg.AuthMode = wire.AuthMode
	hostCfg, err := siem.LoadHostConfig(resolveSiemHostConfigPath())
	if err != nil {
		return cfg, err
	}
	cfg.Endpoint = hostCfg.Endpoint
	cfg.AuthToken = hostCfg.AuthToken
	cfg.CertFile = hostCfg.CertFile
	cfg.KeyFile = hostCfg.KeyFile
	cfg.CAFile = hostCfg.CAFile
	return cfg, nil
}

// resolveSiemSpoolPath returns the per-user spool location (ADR 0021 §6/E6,
// T45). It lives in the user cache directory, not under %ProgramData%, whose
// Users:RX inheritance made the spool readable by every local user. The cache
// directory is per-user and non-roaming: the OS grants owner + SYSTEM +
// Administrators only, so the host can write under the user token while other
// local users cannot read the audit metadata. No environment override: a
// redirectable spool path would be a tampering surface (E2).
func resolveSiemSpoolPath() (string, error) {
	if siemSpoolPathOverride != "" {
		return siemSpoolPathOverride, nil
	}
	dir, err := os.UserCacheDir()
	if err != nil {
		return "", fmt.Errorf("resolve user cache dir: %w", err)
	}
	return filepath.Join(dir, "PrivacyGuardrail", "siem", "spool.jsonl"), nil
}

// resolveSiemHostConfigPath points at the host-local SIEM config (endpoint,
// auth token, cert/key/CA). The directory is located via the machine-level
// ProgramData variable (standard on Windows); no user-writable location is
// consulted (ADR 0021 E2).
func resolveSiemHostConfigPath() string {
	if siemHostConfigPathOverride != "" {
		return siemHostConfigPathOverride
	}
	return filepath.Join(os.Getenv("ProgramData"), "PrivacyGuardrail", "siem-host.json")
}

func eventsToBytes(events []string) [][]byte {
	out := make([][]byte, len(events))
	for i, event := range events {
		out[i] = []byte(event)
	}
	return out
}

// rulesResponse is the shared GET_RULES/FETCH_RULES success envelope: both
// arms answer with the same fields for the same loaded rules shape.
func rulesResponse(loaded LoadedRules) Response {
	return Response{
		ProtocolVersion:   protocolVersion,
		Success:           true,
		HostVersion:       hostVersion,
		Rules:             loaded.Rules,
		RulesHash:         loaded.RulesHash,
		Signature:         loaded.Signature,
		RulesKeyID:        loaded.SignatureKeyID,
		SignatureValid:    loaded.SignatureValid,
		SignatureRequired: loaded.SignatureRequired,
		RulesLoaded:       true,
		RulesCount:        len(loaded.Rules),
		RulesSkipped:      loaded.Skipped,
		SchemaVersion:     loaded.SchemaVersion,
	}
}

// statusResponse is the shared REPORT_STATUS/GET_STATUS envelope: both arms
// marshal the stored snapshot and answer with the same fields.
func statusResponse(path string, snapshot fleet.Snapshot) Response {
	encoded, err := json.Marshal(snapshot)
	if err != nil {
		return failure("fleet status could not be encoded")
	}
	return Response{
		ProtocolVersion: protocolVersion,
		Success:         true,
		HostVersion:     hostVersion,
		StatusPath:      path,
		Status:          encoded,
	}
}

// anchorResponse is the shared ANCHOR_AUDIT_CHECKPOINT/GET_AUDIT_ANCHOR
// success envelope around a stored anchor.
func anchorResponse(anchor auditAnchor) Response {
	encoded, err := json.Marshal(anchor)
	if err != nil {
		return failure("audit anchor could not be encoded")
	}
	return Response{
		ProtocolVersion: protocolVersion,
		Success:         true,
		HostVersion:     hostVersion,
		AuditAnchor:     encoded,
	}
}

// requireValidKeyID is the shared guard of the three vault-key arms: an
// invalid wire key ID fails the request with the raw validation error,
// before any key material is touched.
func requireValidKeyID(rawKeyID string) (rejection Response, valid bool) {
	if err := validateKeyID(rawKeyID); err != nil {
		return failure(err.Error()), false
	}
	return Response{}, true
}

// resolveSiemPreamble is the shared opening of the three SIEM arms: parse
// the request's wire config, then resolve it against the host-local
// custody configuration. Order is fixed (ADR 0021 §2, T50): an invalid
// wire payload fails with siemWireInvalid before any host config is read.
func resolveSiemPreamble(logger *slog.Logger, rawSiem json.RawMessage) (cfg siem.Config, rejection Response, valid bool) {
	wire, err := parseSiemWire(rawSiem)
	if err != nil {
		return cfg, failure(siemWireInvalid), false
	}
	cfg, err = resolveSiemConfig(wire)
	if err != nil {
		logger.Warn("siem_host_config_invalid", "error", err)
		return cfg, failure("siem host config is invalid"), false
	}
	return cfg, Response{}, true
}

func handleGetRules(logger *slog.Logger) Response {
	// A signed tenant pack takes precedence over the legacy rules file.
	// If a pack is active but does not verify, the host says so instead of
	// quietly serving something the tenant did not sign.
	loaded, packPath, err := loadActivePack()
	if err != nil {
		logger.Warn("pack_rejected", "path", packPath, "error", err)
		return failure(packFailure(err))
	}
	if packPath != "" {
		return packResponse(loaded)
	}

	path := resolveRulesPath()
	loadedRules, err := loadRules(path)
	if err != nil {
		logger.Warn("rules_rejected", "error", err)
		return failure(rulesFailure(err))
	}
	return rulesResponse(loadedRules)
}

// handleHealth mirrors the active rule source: a verified pack counts as
// healthy; without a pack, the legacy file decides as before.
func handleHealth(logger *slog.Logger) Response {
	loaded, packPath, err := loadActivePack()
	if err != nil {
		logger.Warn("pack_rejected", "path", packPath, "error", err)
		// Same verdict as GET_RULES: an unverifiable pack is unhealthy, not
		// silently legacy-healthy.
		return Response{
			ProtocolVersion: protocolVersion,
			Success:         false,
			HostVersion:     hostVersion,
			Error:           packFailure(err),
		}
	}
	if packPath != "" {
		return healthFromPack(loaded)
	}

	legacy, err := loadRules(resolveRulesPath())
	response := Response{
		ProtocolVersion:   protocolVersion,
		Success:           err == nil,
		HostVersion:       hostVersion,
		RulesLoaded:       err == nil,
		RulesCount:        len(legacy.Rules),
		RulesSkipped:      legacy.Skipped,
		SchemaVersion:     legacy.SchemaVersion,
		SignatureRequired: legacy.SignatureRequired,
		SignatureValid:    legacy.SignatureValid,
		RulesKeyID:        legacy.SignatureKeyID,
	}
	if err != nil {
		response.Error = rulesFailure(err)
	}
	return response
}

func handleGetPolicy(lastRollbackCounter *int64, logger *slog.Logger) Response {
	path := resolvePolicyPath()
	loaded, err := loadPolicyBundle(path)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return failure("no policy bundle available")
		}
		logger.Warn("policy_rejected", "error", err)
		return failure(err.Error())
	}
	if err := policy.ValidateRollback(loaded.Bundle, lastRollbackCounter); err != nil {
		logger.Warn("policy_rollback_rejected", "error", err)
		return failure(err.Error())
	}
	return Response{
		ProtocolVersion:         protocolVersion,
		Success:                 true,
		HostVersion:             hostVersion,
		Policy:                  loaded.Bundle.Policy,
		PolicyVersion:           loaded.Bundle.PolicyVersion,
		PolicyIssuedAt:          loaded.Bundle.IssuedAt,
		PolicyExpiresAt:         loaded.Bundle.ExpiresAt,
		PolicyRollbackCounter:   loaded.Bundle.RollbackCounter,
		PolicyKeyID:             loaded.SignatureKeyID,
		PolicySignatureValid:    loaded.SignatureValid,
		PolicySignatureRequired: loaded.SignatureRequired,
	}
}

func handleFetchRules(url, signatureURL string, logger *slog.Logger) Response {
	loaded, err := fetchRemoteRules(url, signatureURL)
	if err != nil {
		logger.Warn("remote_rules_rejected", "error", err)
		return failure("remote rules could not be loaded")
	}
	return rulesResponse(loaded)
}

func handleReportStatus(status json.RawMessage, logger *slog.Logger) Response {
	if len(status) == 0 {
		return failure("status is required")
	}
	snapshot, err := fleet.Parse(status)
	if err != nil {
		logger.Warn("fleet_status_rejected", "error", err)
		return failure(err.Error())
	}
	snapshot.HostVersion = &hostVersion
	path, err := resolveFleetStatusPath()
	if err != nil {
		logger.Warn("fleet_status_path_failed", "error", err)
		return failure("fleet status path is unavailable")
	}
	snapshot, err = fleet.Write(snapshot, path)
	if err != nil {
		logger.Warn("fleet_status_write_failed", "error", err)
		return failure("fleet status could not be written")
	}
	return statusResponse(path, snapshot)
}

func handleGetStatus(logger *slog.Logger) Response {
	path, err := resolveFleetStatusPath()
	if err != nil {
		logger.Warn("fleet_status_path_failed", "error", err)
		return failure("fleet status path is unavailable")
	}
	snapshot, err := fleet.Read(path)
	if err != nil {
		return failure("no fleet status has been reported")
	}
	return statusResponse(path, snapshot)
}

func handleAnchorAuditCheckpoint(rawAnchor json.RawMessage, logger *slog.Logger) Response {
	if len(rawAnchor) == 0 {
		return failure("audit anchor is required")
	}
	anchor, err := parseAuditAnchor(rawAnchor)
	if err != nil {
		logger.Warn("audit_anchor_rejected", "error", err)
		return failure(err.Error())
	}
	path, err := resolveAuditAnchorPath()
	if err != nil {
		logger.Warn("audit_anchor_path_failed", "error", err)
		return failure("audit anchor path is unavailable")
	}
	if err := writeAuditAnchor(path, anchor); err != nil {
		logger.Warn("audit_anchor_write_failed", "error", err)
		return failure("audit anchor could not be written")
	}
	return anchorResponse(anchor)
}

func handleGetAuditAnchor(logger *slog.Logger) Response {
	path, err := resolveAuditAnchorPath()
	if err != nil {
		logger.Warn("audit_anchor_path_failed", "error", err)
		return failure("audit anchor path is unavailable")
	}
	anchor, err := readAuditAnchor(path)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return Response{
				ProtocolVersion: protocolVersion,
				Success:         true,
				HostVersion:     hostVersion,
			}
		}
		logger.Warn("audit_anchor_read_failed", "error", err)
		// os.ReadFile reports environment failures as *fs.PathError; only
		// decode failures diagnose the stored anchor itself as tampered.
		var pathErr *fs.PathError
		if errors.As(err, &pathErr) {
			return failure("stored audit anchor could not be read")
		}
		return failure("stored audit anchor is invalid")
	}
	return anchorResponse(anchor)
}

func handleWrapVaultKey(keyID string, rawDataKey string, logger *slog.Logger) Response {
	if rejection, valid := requireValidKeyID(keyID); !valid {
		return rejection
	}
	dataKey, err := decodeDataKey(rawDataKey)
	if err != nil {
		return failure(err.Error())
	}
	wrapped, err := activeKeyWrapper.Wrap(keyID, dataKey)
	if err != nil {
		logger.Warn("os_wrap_failed", "error", err)
		return failure("os keystore wrap failed")
	}
	return Response{
		ProtocolVersion: protocolVersion,
		Success:         true,
		Provider:        activeKeyWrapper.Provider(),
		KeyID:           keyID,
		WrappedKey:      base64.StdEncoding.EncodeToString(wrapped),
	}
}

func handleUnwrapVaultKey(keyID string, rawWrappedKey string, logger *slog.Logger) Response {
	if rejection, valid := requireValidKeyID(keyID); !valid {
		return rejection
	}
	wrapped, err := decodeWrappedKey(rawWrappedKey)
	if err != nil {
		return failure(err.Error())
	}
	dataKey, err := activeKeyWrapper.Unwrap(keyID, wrapped)
	if err != nil {
		logger.Warn("os_unwrap_failed", "error", err)
		return failure("os keystore unwrap failed")
	}
	return Response{
		ProtocolVersion: protocolVersion,
		Success:         true,
		Provider:        activeKeyWrapper.Provider(),
		KeyID:           keyID,
		DataKey:         encodeDataKey(dataKey),
	}
}

func handleDeleteVaultKey(keyID string, logger *slog.Logger) Response {
	if rejection, valid := requireValidKeyID(keyID); !valid {
		return rejection
	}
	if err := activeKeyWrapper.Delete(keyID); err != nil {
		logger.Warn("os_delete_failed", "error", err)
		return failure("os keystore delete failed")
	}
	return Response{
		ProtocolVersion: protocolVersion,
		Success:         true,
		Provider:        activeKeyWrapper.Provider(),
		KeyID:           keyID,
	}
}

func handleGetSiemStatus(rawSiem json.RawMessage, logger *slog.Logger) Response {
	// Strictly read-only (ADR 0021 §8): no send, no write, no secrets.
	cfg, rejection, valid := resolveSiemPreamble(logger, rawSiem)
	if !valid {
		return rejection
	}
	spoolPath, err := resolveSiemSpoolPath()
	if err != nil {
		logger.Warn("siem_status_spool_path_failed", "error", err)
		return failure("siem spool unavailable")
	}
	spool, err := siem.OpenSpoolReadOnly(spoolPath, cfg.MaxSpoolEntries)
	if err != nil {
		logger.Warn("siem_status_spool_unavailable", "error", err)
		return failure("siem spool unavailable")
	}
	encoded, err := json.Marshal(siem.StatusOf(cfg, spool, time.Now()))
	if err != nil {
		return failure("siem status could not be encoded")
	}
	return Response{
		ProtocolVersion: protocolVersion,
		Success:         true,
		HostVersion:     hostVersion,
		SiemStatus:      encoded,
	}
}

func handleValidateSiemConfig(rawSiem json.RawMessage, logger *slog.Logger) Response {
	// Checks the host-local config and TLS material, returns error classes
	// only. Success means the check ran, not that the config is usable.
	cfg, rejection, valid := resolveSiemPreamble(logger, rawSiem)
	if !valid {
		return rejection
	}
	encoded, err := json.Marshal(siem.ValidateConfig(cfg))
	if err != nil {
		return failure("siem validation could not be encoded")
	}
	return Response{
		ProtocolVersion: protocolVersion,
		Success:         true,
		HostVersion:     hostVersion,
		SiemValidation:  encoded,
	}
}

// prepareSiemForwarding resolves the wire config, host config, and sender for
// AUDIT_BATCH. Guards fire in wire→host→auth order; a missing endpoint or
// token is a clear error, never a send to a default target.
func prepareSiemForwarding(rawSiem json.RawMessage, logger *slog.Logger) (cfg siem.Config, sender siem.Sender, rejection Response, valid bool) {
	cfg, rejection, valid = resolveSiemPreamble(logger, rawSiem)
	if !valid {
		return cfg, nil, rejection, false
	}
	if !cfg.Enabled {
		return cfg, nil, failure("siem forwarding disabled or misconfigured"), false
	}

	// Endpoint and token exist only host-locally (ADR 0021 §2, T50); a
	// missing one is a clear error, never a send to a default target.
	if cfg.Endpoint == "" {
		return cfg, nil, failure("siem endpoint is not configured host-locally (siem-host.json)"), false
	}
	if cfg.AuthMode != siem.AuthModeMTLS && cfg.AuthToken == "" {
		return cfg, nil, failure("siem authToken is not configured host-locally (siem-host.json)"), false
	}

	// Authentication is decided before anything is spooled: a missing
	// bearer token or unusable certificate is a clear error, never a
	// silent unauthenticated send or a bearer downgrade (ADR 0021 §3).
	sender = siemSend
	if sender == nil {
		var err error
		sender, err = siem.NewSender(cfg)
		if err != nil {
			logger.Warn("siem_auth_unavailable", "kind", siem.ErrorKindOf(err), "error", err)
			return cfg, nil, failure("siem authentication is not available"), false
		}
	}
	return cfg, sender, Response{}, true
}

// appendAndForward durably spools the batch and forwards best-effort within a
// 10s budget. A forwarding failure is not a request failure: the events are
// durably spooled and retried after the persisted backoff.
func appendAndForward(cfg siem.Config, sender siem.Sender, events []string, logger *slog.Logger) (rejection Response, ok bool) {
	spoolPath, err := resolveSiemSpoolPath()
	if err != nil {
		logger.Warn("siem_spool_path_failed", "error", err)
		return failure("siem spool unavailable"), false
	}
	spool, err := siem.OpenSpool(spoolPath, cfg.MaxSpoolEntries)
	if err != nil {
		logger.Warn("siem_spool_open_failed", "error", err)
		return failure("siem spool unavailable"), false
	}
	if err := spool.AppendBatch(eventsToBytes(events)); err != nil {
		// Loud over silent: the whole batch is rejected, so the extension
		// does not advance its cursor over partially spooled events.
		logger.Warn("siem_event_rejected", "error", err)
		return failure("an audit event was rejected"), false
	}
	if corrupt := spool.Corrupt(); corrupt > 0 {
		logger.Warn("siem_spool_corrupt_lines_isolated", "lines", corrupt)
	}

	forwarder, err := siem.NewForwarder(cfg, spool, sender, nil)
	if err != nil {
		return failure("siem forwarder unavailable"), false
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if _, err := forwarder.TryForward(ctx); err != nil {
		logger.Warn("siem_forward_deferred", "kind", siem.ErrorKindOf(err), "error", err)
	}
	return Response{}, true
}

// handleAuditBatch guards the batch, spools it durably, and forwards
// best-effort. Success means accepted-and-spooled; a forwarding failure only
// logs and retries later.
// handleAuditBatch accepts a batch at-least-once (INTENT, confirmed
// 2026-12-19): a replayed batch is appended to the spool again and
// LastSequence is echoed back unchecked; the SIEM side de-duplicates.
// Monotonic gating would need its own protocol cycle (see the pinned
// duplicate-replay characterization test).
func handleAuditBatch(events []string, lastSequence int64, rawSiem json.RawMessage, logger *slog.Logger) Response {
	if len(events) == 0 {
		return failure("audit batch empty")
	}
	cfg, sender, rejection, valid := prepareSiemForwarding(rawSiem, logger)
	if !valid {
		return rejection
	}
	if rejection, ok := appendAndForward(cfg, sender, events, logger); !ok {
		return rejection
	}
	return Response{
		ProtocolVersion: protocolVersion,
		Success:         true,
		HostVersion:     hostVersion,
		Accepted:        len(events),
		LastSequence:    lastSequence,
	}
}

// handleRequest validates the envelope and dispatches one request. A panic is
// converted into an error response so the host keeps serving the channel.
func handleRequest(request Request, logger *slog.Logger) (response Response) {
	defer func() {
		if recovered := recover(); recovered != nil {
			logger.Error("request_panic",
				"panic", fmt.Sprint(recovered),
				"stack", string(debug.Stack()),
			)
			response = failure("internal error")
		}
	}()

	if request.ProtocolVersion > protocolVersion {
		return failure("unsupported protocol version")
	}

	switch request.Type {
	case "GET_RULES":
		return handleGetRules(logger)

	case "HEALTH":
		return handleHealth(logger)

	case "REPORT_STATUS":
		return handleReportStatus(request.Status, logger)

	case "GET_STATUS":
		return handleGetStatus(logger)

	case "GET_POLICY":
		return handleGetPolicy(request.LastRollbackCounter, logger)

	case "FETCH_RULES":
		return handleFetchRules(request.URL, request.SignatureURL, logger)

	case "PING":
		return Response{
			ProtocolVersion: protocolVersion,
			Success:         true,
			HostVersion:     hostVersion,
		}

	case "VAULT_KEY_STATUS":
		return Response{
			ProtocolVersion:     protocolVersion,
			Success:             true,
			Provider:            activeKeyWrapper.Provider(),
			OsKeystoreAvailable: activeKeyWrapper.Available(),
		}

	case "WRAP_VAULT_KEY":
		return handleWrapVaultKey(request.KeyID, request.DataKey, logger)

	case "UNWRAP_VAULT_KEY":
		return handleUnwrapVaultKey(request.KeyID, request.WrappedKey, logger)

	case "DELETE_VAULT_KEY":
		return handleDeleteVaultKey(request.KeyID, logger)

	case "ANCHOR_AUDIT_CHECKPOINT":
		return handleAnchorAuditCheckpoint(request.AuditAnchor, logger)

	case "GET_AUDIT_ANCHOR":
		return handleGetAuditAnchor(logger)

	case "GET_SIEM_STATUS":
		return handleGetSiemStatus(request.Siem, logger)

	case "VALIDATE_SIEM_CONFIG":
		return handleValidateSiemConfig(request.Siem, logger)

	case "AUDIT_BATCH":
		return handleAuditBatch(request.Events, request.LastSequence, request.Siem, logger)

	default:
		return failure("unknown request type")
	}
}
