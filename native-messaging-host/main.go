package main

import (
	"bufio"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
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

// siemSend delivers audit batches to the webhook; tests swap it for a stub.
var siemSend = siem.HTTPSender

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
// AUDIT_BATCH. It originates in the managed policy, validated on the
// extension side; the host re-checks the essentials before accepting anything.
type siemWireConfig struct {
	Enabled   bool   `json:"enabled"`
	Endpoint  string `json:"endpoint,omitempty"`
	AuthToken string `json:"authToken,omitempty"`
}

func resolveSiemSpoolPath() string {
	if siemSpoolPathOverride != "" {
		return siemSpoolPathOverride
	}
	if fromEnv := os.Getenv("PG_SIEM_SPOOL_PATH"); fromEnv != "" {
		return fromEnv
	}
	return filepath.Join(os.Getenv("ProgramData"), "PrivacyGuardrail", "siem-spool.jsonl")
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
			return failure(err.Error())
		}
		return Response{
			ProtocolVersion:   protocolVersion,
			Success:           true,
			Rules:             loadedRules.Rules,
			RulesHash:         loadedRules.RulesHash,
			Signature:         loadedRules.Signature,
			RulesKeyID:        loadedRules.SignatureKeyID,
			SignatureValid:    loadedRules.SignatureValid,
			SignatureRequired: loadedRules.SignatureRequired,
			RulesLoaded:       true,
			RulesCount:        len(loadedRules.Rules),
			RulesSkipped:      loadedRules.Skipped,
			SchemaVersion:     loadedRules.SchemaVersion,
			HostVersion:       hostVersion,
		}

	case "HEALTH":
		loaded, err := loadRules(resolveRulesPath())
		response = Response{
			ProtocolVersion:   protocolVersion,
			Success:           err == nil,
			HostVersion:       hostVersion,
			RulesLoaded:       err == nil,
			RulesCount:        len(loaded.Rules),
			RulesSkipped:      loaded.Skipped,
			SchemaVersion:     loaded.SchemaVersion,
			SignatureRequired: loaded.SignatureRequired,
			SignatureValid:    loaded.SignatureValid,
			RulesKeyID:        loaded.SignatureKeyID,
		}
		if err != nil {
			response.Error = err.Error()
		}
		return response

	case "REPORT_STATUS":
		if len(request.Status) == 0 {
			return failure("status is required")
		}
		snapshot, err := fleet.Parse(request.Status)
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

	case "GET_STATUS":
		path, err := resolveFleetStatusPath()
		if err != nil {
			logger.Warn("fleet_status_path_failed", "error", err)
			return failure("fleet status path is unavailable")
		}
		snapshot, err := fleet.Read(path)
		if err != nil {
			return failure("no fleet status has been reported")
		}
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

	case "GET_POLICY":
		path := resolvePolicyPath()
		loaded, err := loadPolicyBundle(path)
		if err != nil {
			if errors.Is(err, os.ErrNotExist) {
				return failure("no policy bundle available")
			}
			logger.Warn("policy_rejected", "error", err)
			return failure(err.Error())
		}
		if err := policy.ValidateRollback(loaded.Bundle, request.LastRollbackCounter); err != nil {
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

	case "FETCH_RULES":
		loaded, err := fetchRemoteRules(request.URL, request.SignatureURL)
		if err != nil {
			logger.Warn("remote_rules_rejected", "error", err)
			return failure("remote rules could not be loaded")
		}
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
		if err := validateKeyID(request.KeyID); err != nil {
			return failure(err.Error())
		}
		dataKey, err := decodeDataKey(request.DataKey)
		if err != nil {
			return failure(err.Error())
		}
		wrapped, err := activeKeyWrapper.Wrap(request.KeyID, dataKey)
		if err != nil {
			logger.Warn("os_wrap_failed", "error", err)
			return failure("os keystore wrap failed")
		}
		return Response{
			ProtocolVersion: protocolVersion,
			Success:         true,
			Provider:        activeKeyWrapper.Provider(),
			KeyID:           request.KeyID,
			WrappedKey:      base64.StdEncoding.EncodeToString(wrapped),
		}

	case "UNWRAP_VAULT_KEY":
		if err := validateKeyID(request.KeyID); err != nil {
			return failure(err.Error())
		}
		wrapped, err := decodeWrappedKey(request.WrappedKey)
		if err != nil {
			return failure(err.Error())
		}
		dataKey, err := activeKeyWrapper.Unwrap(request.KeyID, wrapped)
		if err != nil {
			logger.Warn("os_unwrap_failed", "error", err)
			return failure("os keystore unwrap failed")
		}
		return Response{
			ProtocolVersion: protocolVersion,
			Success:         true,
			Provider:        activeKeyWrapper.Provider(),
			KeyID:           request.KeyID,
			DataKey:         encodeDataKey(dataKey),
		}

	case "DELETE_VAULT_KEY":
		if err := validateKeyID(request.KeyID); err != nil {
			return failure(err.Error())
		}
		if err := activeKeyWrapper.Delete(request.KeyID); err != nil {
			logger.Warn("os_delete_failed", "error", err)
			return failure("os keystore delete failed")
		}
		return Response{
			ProtocolVersion: protocolVersion,
			Success:         true,
			Provider:        activeKeyWrapper.Provider(),
			KeyID:           request.KeyID,
		}

	case "ANCHOR_AUDIT_CHECKPOINT":
		if len(request.AuditAnchor) == 0 {
			return failure("audit anchor is required")
		}
		anchor, err := parseAuditAnchor(request.AuditAnchor)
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

	case "GET_AUDIT_ANCHOR":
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
			return failure("stored audit anchor is invalid")
		}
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

	case "AUDIT_BATCH":
		if len(request.Events) == 0 {
			return failure("audit batch empty")
		}
		var wire siemWireConfig
		if len(request.Siem) > 0 {
			if err := json.Unmarshal(request.Siem, &wire); err != nil {
				return failure("siem config is invalid")
			}
		}
		cfg := siem.DefaultConfig()
		cfg.Enabled = wire.Enabled
		cfg.Endpoint = wire.Endpoint
		cfg.AuthToken = wire.AuthToken
		if !cfg.Enabled || cfg.Endpoint == "" {
			return failure("siem forwarding disabled or misconfigured")
		}

		spool, err := siem.OpenSpool(resolveSiemSpoolPath(), cfg.MaxSpoolEntries)
		if err != nil {
			logger.Warn("siem_spool_open_failed", "error", err)
			return failure("siem spool unavailable")
		}
		accepted := 0
		for _, event := range request.Events {
			if err := spool.Append([]byte(event)); err != nil {
				logger.Warn("siem_event_rejected", "error", err)
				break
			}
			accepted++
		}
		if accepted != len(request.Events) {
			// Loud over silent: the extension does not advance its cursor on
			// failure, so a partial batch is retried rather than lost.
			return failure("an audit event was rejected")
		}

		forwarder, err := siem.NewForwarder(cfg, spool, siemSend, nil)
		if err != nil {
			return failure("siem forwarder unavailable")
		}
		// A forwarding failure is not a request failure: the events are
		// durably spooled and retried with the next batch.
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if _, err := forwarder.TryForward(ctx); err != nil {
			logger.Warn("siem_forward_deferred", "error", err)
		}
		return Response{
			ProtocolVersion: protocolVersion,
			Success:         true,
			HostVersion:     hostVersion,
			Accepted:        accepted,
			LastSequence:    request.LastSequence,
		}

	default:
		return failure("unknown request type")
	}
}
