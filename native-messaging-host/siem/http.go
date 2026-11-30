package siem

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"net/http"
)

// HTTPSender posts one batch as newline-delimited JSON to the configured
// webhook with optional bearer auth. mTLS client certificates are stage 2b.
func HTTPSender(ctx context.Context, endpoint, authToken string, batch [][]byte) error {
	if endpoint == "" {
		return errors.New("siem: empty endpoint")
	}
	var body bytes.Buffer
	for i, event := range batch {
		if i > 0 {
			body.WriteByte('\n')
		}
		body.Write(event)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, &body)
	if err != nil {
		return fmt.Errorf("siem: build request: %w", err)
	}
	req.Header.Set("Content-Type", "application/x-ndjson")
	if authToken != "" {
		req.Header.Set("Authorization", "Bearer "+authToken)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return fmt.Errorf("siem: post events: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		return fmt.Errorf("siem: endpoint returned status %d", resp.StatusCode)
	}
	return nil
}
