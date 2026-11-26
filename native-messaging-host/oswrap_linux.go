//go:build linux

package main

import (
	"encoding/base64"
	"errors"
	"fmt"
	"os/exec"
	"strings"
)

// linuxKeyWrapper uses secret-tool (libsecret) when it is installed. A
// headless container without a D-Bus session reports Available but every
// operation fails; the extension then falls back to the passphrase path.
type linuxKeyWrapper struct{}

func defaultKeyWrapper() osKeyWrapper {
	return linuxKeyWrapper{}
}

func (linuxKeyWrapper) Provider() string { return "libsecret" }

func (linuxKeyWrapper) Available() bool {
	_, err := exec.LookPath("secret-tool")
	return err == nil
}

func (linuxKeyWrapper) Wrap(keyID string, dataKey []byte) ([]byte, error) {
	secret := base64.StdEncoding.EncodeToString(dataKey)
	command := exec.Command(
		"secret-tool", "store",
		"--label=Privacy Guardrail vault key",
		"service", libsecretService,
		"key", keyID,
	)
	command.Stdin = strings.NewReader(secret)
	if err := command.Run(); err != nil {
		return nil, errors.New("libsecret store failed")
	}
	return nil, nil
}

func (linuxKeyWrapper) Unwrap(keyID string, _ []byte) ([]byte, error) {
	command := exec.Command(
		"secret-tool", "lookup",
		"service", libsecretService,
		"key", keyID,
	)
	output, err := command.Output()
	if err != nil {
		return nil, errors.New("libsecret lookup failed")
	}
	secret := strings.TrimSpace(string(output))
	key, err := base64.StdEncoding.DecodeString(secret)
	if err != nil || len(key) != vaultKeyBytes {
		return nil, fmt.Errorf("libsecret entry is not a %d-byte key", vaultKeyBytes)
	}
	return key, nil
}

func (linuxKeyWrapper) Delete(keyID string) error {
	command := exec.Command(
		"secret-tool", "clear",
		"service", libsecretService,
		"key", keyID,
	)
	if err := command.Run(); err != nil {
		return errors.New("libsecret deletion failed")
	}
	return nil
}
