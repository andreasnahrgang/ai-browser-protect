// Bifrost Go plugin for Privacy Guardrail (V4).
//
// Deliberately thin: all detection stays in the Privacy Guardrail gateway
// service. This package only implements Bifrost's plugin symbols and forwards
// chat input text to /v1/anonymize. Any error from the service aborts the
// request (fail closed).
//
// The .so is bound to the Bifrost release, Go toolchain, OS and architecture it
// was built against. Rebuild and test it for every supported Bifrost release;
// see docs/developer/bifrost-plugin-design.md.
package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/maximhq/bifrost/core/schemas"
)

const pluginName = "privacy-guardrail"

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

type anonymizeResponse struct {
	Text string `json:"text"`
}

// redact sends one string to the gateway service and returns the masked text.
func redact(config pluginConfig, text string) (string, error) {
	if strings.TrimSpace(text) == "" {
		return text, nil
	}
	if config.serviceURL == "" {
		return "", fmt.Errorf("privacy guardrail: PG_GATEWAY_URL is not configured")
	}
	payload, err := json.Marshal(map[string]string{"text": text})
	if err != nil {
		return "", err
	}
	request, err := http.NewRequest(http.MethodPost, config.serviceURL+"/v1/anonymize", bytes.NewReader(payload))
	if err != nil {
		return "", err
	}
	request.Header.Set("content-type", "application/json")
	if config.token != "" {
		request.Header.Set("authorization", "Bearer "+config.token)
	}
	response, err := httpClient.Do(request)
	if err != nil {
		return "", fmt.Errorf("privacy guardrail: detection service unreachable: %w", err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return "", fmt.Errorf("privacy guardrail: detection service returned %d", response.StatusCode)
	}
	var parsed anonymizeResponse
	if err := json.NewDecoder(response.Body).Decode(&parsed); err != nil {
		return "", err
	}
	return parsed.Text, nil
}

func redactChat(config pluginConfig, chat *schemas.BifrostChatRequest) error {
	if chat == nil {
		return nil
	}
	for index := range chat.Input {
		message := &chat.Input[index]
		if message.Content == nil {
			continue
		}
		if message.Content.ContentStr != nil {
			redacted, err := redact(config, *message.Content.ContentStr)
			if err != nil {
				return err
			}
			message.Content.ContentStr = &redacted
		}
		for blockIndex := range message.Content.ContentBlocks {
			block := &message.Content.ContentBlocks[blockIndex]
			if block.Text == nil {
				continue
			}
			redacted, err := redact(config, *block.Text)
			if err != nil {
				return err
			}
			block.Text = &redacted
		}
	}
	return nil
}

// Bifrost loads these symbols by name from the shared object.

func GetName() string { return pluginName }

func Cleanup() error { return nil }

func PreRequestHook(_ *schemas.BifrostContext, _ *schemas.BifrostRequest) error { return nil }

func PreLLMHook(
	_ *schemas.BifrostContext,
	req *schemas.BifrostRequest,
) (*schemas.BifrostRequest, *schemas.LLMPluginShortCircuit, error) {
	if req == nil {
		return req, nil, nil
	}
	if err := redactChat(loadConfig(), req.ChatRequest); err != nil {
		// Fail closed: the host only logs a plain hook error and continues, so
		// short-circuit with an error response instead.
		status := http.StatusServiceUnavailable
		errorType := "privacy_guardrail_unavailable"
		return req, &schemas.LLMPluginShortCircuit{
			Error: &schemas.BifrostError{
				IsBifrostError: true,
				StatusCode:     &status,
				Error: &schemas.ErrorField{
					Type:    &errorType,
					Message: err.Error(),
				},
			},
		}, nil
	}
	return req, nil, nil
}

func PostLLMHook(
	_ *schemas.BifrostContext,
	resp *schemas.BifrostResponse,
	bifrostErr *schemas.BifrostError,
) (*schemas.BifrostResponse, *schemas.BifrostError, error) {
	// Restoration of placeholders in the response is the next increment; it
	// needs the mapping id from the redaction call kept per request.
	return resp, bifrostErr, nil
}
