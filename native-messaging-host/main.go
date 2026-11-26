package main

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"os"
	"runtime/debug"
	"time"
)

// hostVersion is embedded at build time:
//
//	go build -ldflags "-X main.hostVersion=1.2.3"
var hostVersion = "dev"

func main() {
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
		path := resolveRulesPath()
		loaded, err := loadRules(path)
		if err != nil {
			logger.Warn("rules_rejected", "error", err)
			return failure(err.Error())
		}
		return Response{
			ProtocolVersion:   protocolVersion,
			Success:           true,
			Rules:             loaded.Rules,
			RulesHash:         loaded.RulesHash,
			Signature:         loaded.Signature,
			SignatureValid:    loaded.SignatureValid,
			SignatureRequired: loaded.SignatureRequired,
			RulesLoaded:       true,
			RulesCount:        len(loaded.Rules),
			RulesSkipped:      loaded.Skipped,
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
			SignatureRequired: loaded.SignatureRequired,
			SignatureValid:    loaded.SignatureValid,
		}
		if err != nil {
			response.Error = err.Error()
		}
		return response

	case "PING":
		return Response{
			ProtocolVersion: protocolVersion,
			Success:         true,
			HostVersion:     hostVersion,
		}

	default:
		return failure("unknown request type")
	}
}
