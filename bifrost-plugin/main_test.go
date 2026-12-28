package main

// In-process tests for the request/stream traffic policy against an
// httptest fake of the privacy-guardrail gateway. Run inside the Bifrost
// transport module (see scripts; the mac host has no Go toolchain).

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/maximhq/bifrost/core/schemas"
)

// fakeGateway counts calls and answers like the privacy-guardrail service.
type fakeGateway struct {
	analyzeFn     func(text string) analyzeResponse
	anonymizeFn   func(text string) string
	analyzeCalls   atomic.Int32
	anonymizeCalls atomic.Int32
}

func newFakeGateway(t *testing.T, analyzeFn func(string) analyzeResponse, anonymizeFn func(string) string) *fakeGateway {
	t.Helper()
	f := &fakeGateway{analyzeFn: analyzeFn, anonymizeFn: anonymizeFn}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("content-type", "application/json")
		var payload map[string]string
		_ = json.NewDecoder(r.Body).Decode(&payload)
		text := payload["text"]
		switch r.URL.Path {
		case "/v1/analyze":
			f.analyzeCalls.Add(1)
			_ = json.NewEncoder(w).Encode(f.analyzeFn(text))
		case "/v1/anonymize":
			f.anonymizeCalls.Add(1)
			_ = json.NewEncoder(w).Encode(anonymizeResponse{Text: f.anonymizeFn(text)})
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(server.Close)
	t.Setenv("PG_GATEWAY_URL", server.URL)
	return f
}

func verdictFile(t *testing.T) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "verdicts.jsonl")
	t.Setenv("PG_GUARDRAIL_VERDICTS", path)
	return path
}

func lastVerdict(t *testing.T, path string) verdict {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read verdicts: %v", err)
	}
	lines := strings.Split(strings.TrimSpace(string(data)), "\n")
	if len(lines) == 0 || lines[0] == "" {
		t.Fatal("no verdict lines written")
	}
	var v verdict
	if err := json.Unmarshal([]byte(lines[len(lines)-1]), &v); err != nil {
		t.Fatalf("verdict line is not JSON: %v", err)
	}
	return v
}

func makeRequest(text string) *schemas.BifrostRequest {
	content := text
	return &schemas.BifrostRequest{
		ChatRequest: &schemas.BifrostChatRequest{
			Input: []schemas.ChatMessage{{
				Role:    schemas.ChatMessageRoleUser,
				Content: &schemas.ChatMessageContent{ContentStr: &content},
			}},
		},
	}
}

func makeChunk(text string) *schemas.BifrostStreamChunk {
	content := text
	return &schemas.BifrostStreamChunk{
		BifrostChatResponse: &schemas.BifrostChatResponse{
			Choices: []schemas.BifrostResponseChoice{{
				Index: 0,
				ChatStreamResponseChoice: &schemas.ChatStreamResponseChoice{
					Delta: &schemas.ChatStreamResponseChoiceDelta{Content: &content},
				},
			}},
		},
	}
}

func chunkContent(chunk *schemas.BifrostStreamChunk) string {
	if c := streamContent(chunk); c != nil {
		return *c
	}
	return "<nil>"
}

func blockMessage(short *schemas.LLMPluginShortCircuit) string {
	if short == nil || short.Response == nil || short.Response.ChatResponse == nil ||
		len(short.Response.ChatResponse.Choices) == 0 {
		return ""
	}
	choice := short.Response.ChatResponse.Choices[0].ChatNonStreamResponseChoice
	if choice == nil || choice.Message == nil || choice.Message.Content == nil ||
		choice.Message.Content.ContentStr == nil {
		return ""
	}
	return *choice.Message.Content.ContentStr
}

func TestGetNameMatchesBifrostConfig(t *testing.T) {
	if GetName() != "privacy-guardrail" {
		t.Fatalf("name %q must match plugins[].name in the bifrost config", GetName())
	}
}

func TestPreLLMHook_BlocksCompanySecret(t *testing.T) {
	f := newFakeGateway(t, func(string) analyzeResponse {
		return analyzeResponse{
			Findings: []analyzeFinding{{
				EntityType: "LICENCE_KEY", Source: "company-secret",
				RuleID: "licence-key", Severity: "high",
			}},
			Count: 1,
		}
	}, nil)
	vp := verdictFile(t)

	out, short, err := PreLLMHook(nil, makeRequest("our licence key is LIC-SECRET-1"))
	if err != nil || out == nil {
		t.Fatalf("hook returned err=%v", err)
	}
	if short == nil || short.Response == nil {
		t.Fatal("company secret must BLOCK via short-circuit response")
	}
	if msg := blockMessage(short); !strings.Contains(msg, "company secret") {
		t.Fatalf("block message %q", msg)
	}
	if f.anonymizeCalls.Load() != 0 {
		t.Fatal("block path must never call anonymize")
	}
	v := lastVerdict(t, vp)
	if v.Decision != "block" || v.Reason != "company_secrets" {
		t.Fatalf("verdict %+v", v)
	}
	if len(v.CompanyHits) != 1 || v.CompanyHits[0].RuleID != "licence-key" {
		t.Fatalf("company hits %+v", v.CompanyHits)
	}
}

func TestPreLLMHook_RedactsGenericPii(t *testing.T) {
	f := newFakeGateway(t, func(string) analyzeResponse {
		return analyzeResponse{
			Findings: []analyzeFinding{{EntityType: "EMAIL_ADDRESS", Source: "regex"}},
			Count:    1,
		}
	}, func(text string) string { return "masked[" + text + "]" })
	vp := verdictFile(t)

	req := makeRequest("contact me at jane@example.com")
	_, short, err := PreLLMHook(nil, req)
	if err != nil {
		t.Fatalf("hook returned err=%v", err)
	}
	if short != nil {
		t.Fatal("generic PII must be redacted in place, not blocked")
	}
	got := *req.ChatRequest.Input[0].Content.ContentStr
	if got != "masked[contact me at jane@example.com]" {
		t.Fatalf("request not redacted: %q", got)
	}
	if f.anonymizeCalls.Load() != 1 {
		t.Fatalf("anonymize calls: %d", f.anonymizeCalls.Load())
	}
	v := lastVerdict(t, vp)
	if v.Decision != "redact" || v.GenericHits != 1 {
		t.Fatalf("verdict %+v", v)
	}
}

func TestPreLLMHook_AllowsCleanSingleCall(t *testing.T) {
	f := newFakeGateway(t, func(string) analyzeResponse { return analyzeResponse{} }, nil)
	vp := verdictFile(t)

	req := makeRequest("clean prompt")
	_, short, err := PreLLMHook(nil, req)
	if err != nil || short != nil {
		t.Fatalf("clean input must pass: short=%v err=%v", short, err)
	}
	if f.analyzeCalls.Load() != 1 || f.anonymizeCalls.Load() != 0 {
		t.Fatalf("calls analyze=%d anonymize=%d", f.analyzeCalls.Load(), f.anonymizeCalls.Load())
	}
	if *req.ChatRequest.Input[0].Content.ContentStr != "clean prompt" {
		t.Fatal("clean input must be untouched")
	}
	v := lastVerdict(t, vp)
	if v.Decision != "allow" || v.GenericHits != 0 || v.CompanyHits != nil {
		t.Fatalf("verdict %+v", v)
	}
}

func TestPreLLMHook_FailClosedOnServiceDown(t *testing.T) {
	t.Setenv("PG_GATEWAY_URL", "http://127.0.0.1:1") // closed port: fails fast
	vp := verdictFile(t)

	_, short, err := PreLLMHook(nil, makeRequest("any prompt"))
	if err != nil {
		t.Fatalf("hook must convert service failure into a short-circuit, err=%v", err)
	}
	if short == nil || short.Error == nil {
		t.Fatal("service down must fail closed via BifrostError")
	}
	if short.Error.StatusCode == nil || *short.Error.StatusCode != http.StatusServiceUnavailable {
		t.Fatalf("status %+v", short.Error.StatusCode)
	}
	if short.Error.Error == nil || short.Error.Error.Type == nil ||
		*short.Error.Error.Type != "privacy_guardrail_unavailable" {
		t.Fatal("error type must be privacy_guardrail_unavailable")
	}
	v := lastVerdict(t, vp)
	if v.Decision != "block" || v.Reason != "service_error" {
		t.Fatalf("verdict %+v", v)
	}
}

func TestPreLLMHook_CapBlockWithoutGatewayCall(t *testing.T) {
	t.Setenv("PG_GUARDRAIL_MAX_INPUT_BYTES", "64")
	f := newFakeGateway(t, func(string) analyzeResponse { return analyzeResponse{} }, nil)
	vp := verdictFile(t)

	_, short, _ := PreLLMHook(nil, makeRequest(strings.Repeat("x", 200)))
	if short == nil || short.Response == nil {
		t.Fatal("oversized input must BLOCK")
	}
	if msg := blockMessage(short); !strings.Contains(msg, "input limit") {
		t.Fatalf("block message %q", msg)
	}
	if f.analyzeCalls.Load() != 0 {
		t.Fatal("cap-block must never reach the gateway")
	}
	v := lastVerdict(t, vp)
	if v.Decision != "block" || v.Reason != "input_cap" || v.InputBytes != 200 {
		t.Fatalf("verdict %+v", v)
	}
}

func TestPreLLMHook_PanicContained(t *testing.T) {
	t.Setenv("PG_GUARDRAIL_INJECT_PANIC", "request")

	_, short, err := PreLLMHook(nil, makeRequest("any prompt"))
	if err != nil {
		t.Fatalf("panic must degrade to a short-circuit, not escape: err=%v", err)
	}
	if short == nil || short.Error == nil || short.Error.StatusCode == nil ||
		*short.Error.StatusCode != http.StatusServiceUnavailable {
		t.Fatal("panic must fail closed with 503")
	}
	// Body is deliberately static (no internals leak, F14); the panic detail
	// itself goes to gateway stderr.
	if msg := short.Error.Error.Message; !strings.Contains(msg, "unavailable (fail-closed)") {
		t.Fatalf("panic message %q", msg)
	}
}

func TestStreamChunkHook_RedactsChunk(t *testing.T) {
	_ = newFakeGateway(t, nil, func(string) string { return "REDACTED" })
	vp := verdictFile(t)

	chunk := makeChunk("stream text with a secret")
	out, err := HTTPTransportStreamChunkHook(nil, nil, chunk)
	if err != nil || out == nil {
		t.Fatalf("hook err=%v", err)
	}
	if got := chunkContent(chunk); got != "REDACTED" {
		t.Fatalf("chunk content %q", got)
	}
	v := lastVerdict(t, vp)
	if v.Decision != "redact" || v.Phase != "stream" {
		t.Fatalf("verdict %+v", v)
	}
}

func TestStreamChunkHook_EmptyOnServiceDown(t *testing.T) {
	t.Setenv("PG_GATEWAY_URL", "http://127.0.0.1:1")
	vp := verdictFile(t)

	chunk := makeChunk("leaky stream content")
	out, err := HTTPTransportStreamChunkHook(nil, nil, chunk)
	if err != nil || out == nil {
		t.Fatalf("hook must keep the stream alive, err=%v", err)
	}
	if got := chunkContent(chunk); got != "" {
		t.Fatalf("service down must empty the chunk, got %q", got)
	}
	v := lastVerdict(t, vp)
	if v.Decision != "block" || v.Reason != "stream_redact_failed" {
		t.Fatalf("verdict %+v", v)
	}
}

func TestStreamChunkHook_PanicContained(t *testing.T) {
	_ = newFakeGateway(t, nil, nil)
	t.Setenv("PG_GUARDRAIL_INJECT_PANIC", "stream")
	vp := verdictFile(t)

	chunk := makeChunk("leaky chunk")
	out, err := HTTPTransportStreamChunkHook(nil, nil, chunk)
	if err != nil || out == nil {
		t.Fatalf("hook must survive the panic, err=%v", err)
	}
	if got := chunkContent(chunk); got != "" {
		t.Fatalf("panic must empty the chunk, got %q", got)
	}
	v := lastVerdict(t, vp)
	if v.Decision != "block" || v.Reason != "stream_panic" || v.InputBytes != len("leaky chunk") {
		t.Fatalf("verdict %+v", v)
	}
}

func TestPreLLMHookFailsClosedOnNonChatRequest(t *testing.T) {
	_ = verdictFile(t)
	_, short, err := PreLLMHook(nil, &schemas.BifrostRequest{})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if short == nil || short.Error == nil || short.Error.StatusCode == nil || *short.Error.StatusCode != 503 {
		t.Fatalf("expected fail-closed 503 for unscannable request type, got %+v", short)
	}
}

func TestPostLLMHookRedactsNonStreamResponse(t *testing.T) {
	path := verdictFile(t)
	newFakeGateway(t,
		func(string) analyzeResponse {
			return analyzeResponse{Findings: []analyzeFinding{{EntityType: "EMAIL", Source: "regex"}}, Count: 1}
		},
		func(string) string { return "REDACTED-RESPONSE" },
	)
	content := "leaky assistant response"
	resp := &schemas.BifrostResponse{ChatResponse: &schemas.BifrostChatResponse{
		Choices: []schemas.BifrostResponseChoice{{
			Index: 0,
			ChatNonStreamResponseChoice: &schemas.ChatNonStreamResponseChoice{
				Message: &schemas.ChatMessage{
					Role:    schemas.ChatMessageRoleAssistant,
					Content: &schemas.ChatMessageContent{ContentStr: &content},
				},
			},
		}},
	}}
	out, errOut, err := PostLLMHook(nil, resp, nil)
	if err != nil || errOut != nil {
		t.Fatalf("unexpected error: %v / %v", err, errOut)
	}
	got := *out.ChatResponse.Choices[0].ChatNonStreamResponseChoice.Message.Content.ContentStr
	if got != "REDACTED-RESPONSE" {
		t.Fatalf("expected redacted response content, got %q", got)
	}
	v := lastVerdict(t, path)
	if v.Phase != "response" || v.Decision != "redact" {
		t.Fatalf("expected response/redact verdict, got %+v", v)
	}
}

func TestPostLLMHookEmptiesResponseWhenServiceDown(t *testing.T) {
	_ = verdictFile(t)
	t.Setenv("PG_GATEWAY_URL", "http://127.0.0.1:1")
	content := "leaky assistant response"
	resp := &schemas.BifrostResponse{ChatResponse: &schemas.BifrostChatResponse{
		Choices: []schemas.BifrostResponseChoice{{
			Index: 0,
			ChatNonStreamResponseChoice: &schemas.ChatNonStreamResponseChoice{
				Message: &schemas.ChatMessage{
					Role:    schemas.ChatMessageRoleAssistant,
					Content: &schemas.ChatMessageContent{ContentStr: &content},
				},
			},
		}},
	}}
	out, _, err := PostLLMHook(nil, resp, nil)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	got := *out.ChatResponse.Choices[0].ChatNonStreamResponseChoice.Message.Content.ContentStr
	if got != "" {
		t.Fatalf("expected emptied response content on service down, got %q", got)
	}
}
