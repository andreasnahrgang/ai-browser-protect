// Bifrost Go plugin for Privacy Guardrail (V5.1).
//
// Deliberately thin: all detection stays in the Privacy Guardrail gateway
// service. This package enforces the traffic policy on the request path:
//
//   - company-secret hits (source "company-secret") -> BLOCK (short-circuit,
//     the provider is never called, no placeholders are created for them)
//   - generic PII hits                             -> anonymize as before
//   - input above PG_GUARDRAIL_MAX_INPUT_BYTES      -> BLOCK (closes the
//     engine's silent-empty window above its own hard input limit)
//   - service unreachable/error                    -> 503 fail closed
//   - every streaming chunk                        -> anonymize; on error the
//     chunk content is emptied (fail closed), the stream stays alive
//
// Every hook is panic-contained: a crashing plugin must never kill the
// gateway — panics degrade to the same fail-closed paths as service errors.
//
// Verdicts (metadata only, never matched text) are appended as JSONL to
// PG_GUARDRAIL_VERDICTS for the ofs attestation chain; each request carries a
// generated request id that is also sent as X-PG-Request-Id to correlate the
// gateway audit log.
//
// The .so is bound to the Bifrost release, Go toolchain, OS and architecture it
// was built against. Rebuild and test it for every supported Bifrost release;
// see docs/developer/bifrost-plugin-design.md.
package main

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/maximhq/bifrost/core/schemas"
)

const pluginName = "privacy-guardrail"

const defaultMaxInputBytes = 256 * 1024

type pluginConfig struct {
	serviceURL string
	token      string
}

func loadConfig() pluginConfig {
	return pluginConfig{
		serviceURL: strings.TrimRight(os.Getenv("PG_GATEWAY_URL"), "/"),
		token:      os.Getenv("PG_GATEWAY_TOKEN"),
	}
}

var httpClient = &http.Client{Timeout: requestTimeout()}

func requestTimeout() time.Duration {
	const defaultMs = 5000
	raw := os.Getenv("PG_GATEWAY_REQUEST_BUDGET_MS")
	if raw == "" {
		return defaultMs * time.Millisecond
	}
	parsed, err := strconv.Atoi(raw)
	if err != nil || parsed <= 0 {
		return defaultMs * time.Millisecond
	}
	return time.Duration(parsed) * time.Millisecond
}

func maxInputBytes() int {
	raw := os.Getenv("PG_GUARDRAIL_MAX_INPUT_BYTES")
	if raw == "" {
		return defaultMaxInputBytes
	}
	parsed, err := strconv.Atoi(raw)
	if err != nil || parsed <= 0 {
		return defaultMaxInputBytes
	}
	return parsed
}

// newRequestID returns a short correlation id (best effort, never empty).
func newRequestID() string {
	var buf [8]byte
	if _, err := rand.Read(buf[:]); err != nil {
		return fmt.Sprintf("t%d", time.Now().UnixNano())
	}
	return hex.EncodeToString(buf[:])
}

// injectPanic is a test-only seam: setting PG_GUARDRAIL_INJECT_PANIC=<phase>
// makes that policy phase panic so tests can prove the fail-closed recover
// paths. Never set this in production.
func injectPanic(phase string) {
	if os.Getenv("PG_GUARDRAIL_INJECT_PANIC") == phase {
		panic("privacy guardrail: injected " + phase + " panic")
	}
}

type anonymizeResponse struct {
	Text string `json:"text"`
}

// analyzeFinding mirrors the gateway's metadata-only RawFinding (subset).
type analyzeFinding struct {
	EntityType string `json:"entity_type"`
	Source     string `json:"source"`
	RuleID     string `json:"rule_id,omitempty"`
	Severity   string `json:"severity,omitempty"`
}

func (f analyzeFinding) isCompanySecret() bool {
	return f.Source == "company-secret" || f.RuleID != ""
}

type analyzeResponse struct {
	Findings []analyzeFinding `json:"findings"`
	Count    int              `json:"count"`
}

func postJSON(
	config pluginConfig,
	path string,
	payload map[string]string,
	out any,
	requestID string,
) error {
	if config.serviceURL == "" {
		return fmt.Errorf("privacy guardrail: PG_GATEWAY_URL is not configured")
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	request, err := http.NewRequest(http.MethodPost, config.serviceURL+path, bytes.NewReader(body))
	if err != nil {
		return err
	}
	request.Header.Set("content-type", "application/json")
	if config.token != "" {
		request.Header.Set("authorization", "Bearer "+config.token)
	}
	if requestID != "" {
		request.Header.Set("x-pg-request-id", requestID)
	}
	response, err := httpClient.Do(request)
	if err != nil {
		return fmt.Errorf("privacy guardrail: detection service unreachable: %w", err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return fmt.Errorf("privacy guardrail: detection service returned %d", response.StatusCode)
	}
	return json.NewDecoder(response.Body).Decode(out)
}

// analyze asks the gateway for metadata-only findings; never carries values back.
func analyze(config pluginConfig, text, requestID string) (analyzeResponse, error) {
	var parsed analyzeResponse
	err := postJSON(config, "/v1/analyze", map[string]string{"text": text}, &parsed, requestID)
	return parsed, err
}

// redact sends one string to the gateway service and returns the masked text.
func redact(config pluginConfig, text, requestID string) (string, error) {
	if strings.TrimSpace(text) == "" {
		return text, nil
	}
	var parsed anonymizeResponse
	if err := postJSON(config, "/v1/anonymize", map[string]string{"text": text}, &parsed, requestID); err != nil {
		return "", err
	}
	return parsed.Text, nil
}

// companyHit is the metadata-only record of one company-secret detection.
type companyHit struct {
	EntityType string `json:"entity_type"`
	RuleID     string `json:"rule_id,omitempty"`
	Severity   string `json:"severity,omitempty"`
}

// verdict is one evidence line for the ofs attestation chain.
type verdict struct {
	TS          string       `json:"ts"`
	RequestID   string       `json:"request_id"`
	Phase       string       `json:"phase"`    // request | stream
	Decision    string       `json:"decision"` // block | redact | allow
	Reason      string       `json:"reason,omitempty"`
	CompanyHits []companyHit `json:"company_hits,omitempty"`
	GenericHits int          `json:"generic_hits"`
	InputBytes  int          `json:"input_bytes"`
	MS          int64        `json:"ms"`
}

var verdictMu sync.Mutex

// logVerdict appends a metadata-only verdict line. Evidence is best effort:
// logging problems must never change the traffic decision.
func logVerdict(v verdict) {
	path := os.Getenv("PG_GUARDRAIL_VERDICTS")
	if path == "" {
		return
	}
	v.TS = time.Now().UTC().Format(time.RFC3339Nano)
	line, err := json.Marshal(v)
	if err != nil {
		return
	}
	verdictMu.Lock()
	defer verdictMu.Unlock()
	file, err := os.OpenFile(path, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644)
	if err != nil {
		fmt.Fprintf(os.Stderr, "privacy guardrail: cannot write verdicts: %v\n", err)
		return
	}
	defer file.Close()
	if _, err := file.Write(append(line, '\n')); err != nil {
		fmt.Fprintf(os.Stderr, "privacy guardrail: cannot write verdicts: %v\n", err)
	}
}

// blockShortCircuit answers the request without calling any provider.
func blockShortCircuit(req *schemas.BifrostRequest, message string) *schemas.LLMPluginShortCircuit {
	// content_filter marks the block as such for downstream consumers (the
	// ofs harness adapter turns it into a non-zero exit).
	finishReason := "content_filter"
	provider, model, _ := req.GetRequestFields()
	return &schemas.LLMPluginShortCircuit{
		Response: &schemas.BifrostResponse{
			ChatResponse: &schemas.BifrostChatResponse{
				Model: model,
				Choices: []schemas.BifrostResponseChoice{{
					Index: 0,
					ChatNonStreamResponseChoice: &schemas.ChatNonStreamResponseChoice{
						Message: &schemas.ChatMessage{
							Role:    schemas.ChatMessageRoleAssistant,
							Content: &schemas.ChatMessageContent{ContentStr: &message},
						},
					},
					FinishReason: &finishReason,
				}},
				ExtraFields: schemas.BifrostResponseExtraFields{
					RequestType:            req.RequestType,
					Provider:               provider,
					OriginalModelRequested: model,
				},
			},
		},
	}
}

// failClosedShortCircuit turns a service failure into a hard 503 — the host
// would only log a plain hook error and continue.
func failClosedShortCircuit(err error) *schemas.LLMPluginShortCircuit {
	status := http.StatusServiceUnavailable
	errorType := "privacy_guardrail_unavailable"
	// Static message: the raw error can name internal hosts/URLs and must not
	// reach the caller. The detail goes to the gateway log only.
	message := "privacy guardrail unavailable (fail-closed)"
	_ = err
	return &schemas.LLMPluginShortCircuit{
		Error: &schemas.BifrostError{
			IsBifrostError: true,
			StatusCode:     &status,
			Error: &schemas.ErrorField{
				Type:    &errorType,
				Message: message,
			},
		},
	}
}

// forEachText calls visit for every text part of the chat input.
func forEachText(chat *schemas.BifrostChatRequest, visit func(text *string)) {
	if chat == nil {
		return
	}
	for index := range chat.Input {
		message := &chat.Input[index]
		if message.Content == nil {
			continue
		}
		if message.Content.ContentStr != nil {
			visit(message.Content.ContentStr)
		}
		for blockIndex := range message.Content.ContentBlocks {
			block := &message.Content.ContentBlocks[blockIndex]
			if block.Text != nil {
				visit(block.Text)
			}
		}
	}
}

func chatInputBytes(chat *schemas.BifrostChatRequest) int {
	total := 0
	forEachText(chat, func(text *string) { total += len(*text) })
	return total
}

func redactChat(config pluginConfig, chat *schemas.BifrostChatRequest, requestID string) error {
	var failure error
	forEachText(chat, func(text *string) {
		if failure != nil {
			return
		}
		if strings.TrimSpace(*text) == "" {
			return
		}
		redacted, err := redact(config, *text, requestID)
		if err != nil {
			failure = err
			return
		}
		*text = redacted
	})
	return failure
}

// analyzeChat aggregates metadata findings over all input texts.
func analyzeChat(config pluginConfig, chat *schemas.BifrostChatRequest, requestID string) (company []companyHit, generic int, err error) {
	var failure error
	forEachText(chat, func(text *string) {
		if failure != nil || strings.TrimSpace(*text) == "" {
			return
		}
		parsed, analyzeErr := analyze(config, *text, requestID)
		if analyzeErr != nil {
			failure = analyzeErr
			return
		}
		for _, finding := range parsed.Findings {
			if finding.isCompanySecret() {
				company = append(company, companyHit{
					EntityType: finding.EntityType,
					RuleID:     finding.RuleID,
					Severity:   finding.Severity,
				})
				continue
			}
			generic++
		}
	})
	return company, generic, failure
}

func msSince(started time.Time) int64 { return time.Since(started).Milliseconds() }

// preLLM is the request-path policy. The exported hook below contains it so a
// panic degrades to fail-closed instead of killing the gateway.
func preLLM(req *schemas.BifrostRequest) *schemas.LLMPluginShortCircuit {
	started := time.Now()
	requestID := newRequestID()
	config := loadConfig()
	injectPanic("request")
	inputBytes := chatInputBytes(req.ChatRequest)

	// Policy: oversized inputs block (never skip) — closes the engine's
	// silent-empty window above its own hard input limit.
	if inputBytes > maxInputBytes() {
		logVerdict(verdict{RequestID: requestID, Phase: "request", Decision: "block", Reason: "input_cap", InputBytes: inputBytes, MS: msSince(started)})
		return blockShortCircuit(
			req,
			"privacy guardrail: request exceeds the configured input limit; nothing was sent to any model",
		)
	}

	company, generic, analyzeErr := analyzeChat(config, req.ChatRequest, requestID)
	if analyzeErr != nil {
		logVerdict(verdict{RequestID: requestID, Phase: "request", Decision: "block", Reason: "service_error", InputBytes: inputBytes, MS: msSince(started)})
		return failClosedShortCircuit(analyzeErr)
	}

	if len(company) > 0 {
		logVerdict(verdict{
			RequestID: requestID, Phase: "request", Decision: "block", Reason: "company_secrets",
			CompanyHits: company, GenericHits: generic, InputBytes: inputBytes, MS: msSince(started),
		})
		return blockShortCircuit(
			req,
			"privacy guardrail: blocked — company secret detected; nothing was sent to any model",
		)
	}

	if generic > 0 {
		if err := redactChat(config, req.ChatRequest, requestID); err != nil {
			logVerdict(verdict{RequestID: requestID, Phase: "request", Decision: "block", Reason: "service_error", GenericHits: generic, InputBytes: inputBytes, MS: msSince(started)})
			return failClosedShortCircuit(err)
		}
		logVerdict(verdict{RequestID: requestID, Phase: "request", Decision: "redact", Reason: "generic_pii", GenericHits: generic, InputBytes: inputBytes, MS: msSince(started)})
		return nil
	}

	logVerdict(verdict{RequestID: requestID, Phase: "request", Decision: "allow", InputBytes: inputBytes, MS: msSince(started)})
	return nil
}

// Bifrost loads these symbols by name from the shared object.

func GetName() string { return pluginName }

func Cleanup() error { return nil }

func PreRequestHook(_ *schemas.BifrostContext, _ *schemas.BifrostRequest) error { return nil }

func PreLLMHook(
	_ *schemas.BifrostContext,
	req *schemas.BifrostRequest,
) (out *schemas.BifrostRequest, short *schemas.LLMPluginShortCircuit, err error) {
	out = req
	if req == nil {
		return
	}
	if req.ChatRequest == nil {
		// Fail closed on request types the guardrail cannot scan
		// (embeddings, transcription, tool-only payloads …): they must not
		// pass unexamined just because they are not chat messages.
		short = failClosedShortCircuit(
			fmt.Errorf("privacy guardrail: unscannable request type; blocked (fail-closed)"),
		)
		return
	}
	// Panic containment: a crashing policy degrades to fail-closed instead of
	// killing the gateway process.
	defer func() {
		if r := recover(); r != nil {
			fmt.Fprintf(os.Stderr, "privacy guardrail: recovered panic in request phase: %v\n", r)
			short = failClosedShortCircuit(fmt.Errorf("privacy guardrail: internal panic: %v", r))
		}
	}()
	short = preLLM(req)
	return
}

func PostLLMHook(
	_ *schemas.BifrostContext,
	resp *schemas.BifrostResponse,
	bifrostErr *schemas.BifrostError,
) (out *schemas.BifrostResponse, errOut *schemas.BifrostError, err error) {
	out, errOut = resp, bifrostErr
	defer func() {
		if r := recover(); r != nil {
			// A crashing response-side policy must not leak the response.
			fmt.Fprintf(os.Stderr, "privacy guardrail: recovered panic in response phase: %v\n", r)
			out = emptyResponse(resp)
			logVerdict(verdict{Phase: "response", Decision: "block", Reason: "stream_panic"})
			err = fmt.Errorf("privacy guardrail: post-hook panic: %v", r)
		}
	}()
	err = postLLM(resp, bifrostErr)
	return
}

// postLLM redacts non-stream response content (fail closed: a service failure
// empties the response instead of leaking it — the request side already had
// the full prompt, so blocking here adds no value, only content hygiene).
func postLLM(resp *schemas.BifrostResponse, bifrostErr *schemas.BifrostError) error {
	if resp == nil || bifrostErr != nil || resp.ChatResponse == nil {
		return nil
	}
	started := time.Now()
	requestID := newRequestID()
	config := loadConfig()
	var failure error
	changed := false
	for index := range resp.ChatResponse.Choices {
		nonStream := resp.ChatResponse.Choices[index].ChatNonStreamResponseChoice
		if nonStream == nil || nonStream.Message == nil || nonStream.Message.Content == nil ||
			nonStream.Message.Content.ContentStr == nil ||
			strings.TrimSpace(*nonStream.Message.Content.ContentStr) == "" {
			continue
		}
		content := nonStream.Message.Content.ContentStr
		original := *content
		redacted, err := redact(config, original, requestID)
		if err != nil {
			empty := ""
			*content = empty
			failure = err
			continue
		}
		if redacted != original {
			*content = redacted
			changed = true
		}
	}
	if failure != nil {
		logVerdict(verdict{RequestID: requestID, Phase: "response", Decision: "block", Reason: "service_error", MS: msSince(started)})
	} else if changed {
		logVerdict(verdict{RequestID: requestID, Phase: "response", Decision: "redact", Reason: "generic_pii", MS: msSince(started)})
	}
	// Clean responses stay unlogged: verdicts count decisions, not traffic.
	return nil
}

// emptyResponse blanks every response content string (panic containment).
func emptyResponse(resp *schemas.BifrostResponse) *schemas.BifrostResponse {
	if resp == nil || resp.ChatResponse == nil {
		return resp
	}
	for index := range resp.ChatResponse.Choices {
		nonStream := resp.ChatResponse.Choices[index].ChatNonStreamResponseChoice
		if nonStream != nil && nonStream.Message != nil && nonStream.Message.Content != nil &&
			nonStream.Message.Content.ContentStr != nil {
			empty := ""
			*nonStream.Message.Content.ContentStr = empty
		}
	}
	return resp
}

// streamContent extracts the mutable content pointer of the first chunk choice.
func streamContent(chunk *schemas.BifrostStreamChunk) *string {
	if chunk == nil || chunk.BifrostChatResponse == nil || len(chunk.BifrostChatResponse.Choices) == 0 {
		return nil
	}
	choice := chunk.BifrostChatResponse.Choices[0].ChatStreamResponseChoice
	if choice == nil || choice.Delta == nil {
		return nil
	}
	return choice.Delta.Content
}

func HTTPTransportStreamChunkHook(
	_ *schemas.BifrostContext,
	_ *schemas.HTTPRequest,
	chunk *schemas.BifrostStreamChunk,
) (out *schemas.BifrostStreamChunk, err error) {
	// Named returns: a recovered panic must still return the chunk itself —
	// a nil return would tear down the whole stream in the transport.
	out = chunk
	content := streamContent(chunk)
	if content == nil || *content == "" {
		return
	}
	// Panic containment: a crashing redaction empties the chunk (fail closed)
	// instead of killing the gateway or leaking the chunk unredacted.
	defer func() {
		if r := recover(); r != nil {
			fmt.Fprintf(os.Stderr, "privacy guardrail: recovered panic in stream phase: %v\n", r)
			n := len(*content)
			*content = ""
			logVerdict(verdict{Phase: "stream", Decision: "block", Reason: "stream_panic", InputBytes: n})
		}
	}()
	injectPanic("stream")
	started := time.Now()
	original := *content
	redacted, err := redact(loadConfig(), original, newRequestID())
	if err != nil {
		// Fail closed inside the stream: drop the chunk content, keep the stream alive.
		empty := ""
		*content = empty
		logVerdict(verdict{Phase: "stream", Decision: "block", Reason: "stream_redact_failed", InputBytes: len(original), MS: msSince(started)})
		return chunk, nil
	}
	if redacted != original {
		*content = redacted
		logVerdict(verdict{Phase: "stream", Decision: "redact", Reason: "generic_pii", InputBytes: len(original), MS: msSince(started)})
	}
	// Clean chunks stay unlogged: verdicts count decisions, not traffic.
	return chunk, nil
}
