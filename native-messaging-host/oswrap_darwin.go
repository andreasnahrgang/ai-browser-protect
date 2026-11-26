//go:build darwin

package main

import (
	"encoding/base64"
	"errors"
	"fmt"
	"os/exec"
	"strings"
)

// darwinKeyWrapper stores the raw data key in the user's login Keychain under
// a service/account pair. `security` is part of macOS and needs no extra
// dependency. The key is passed as an argv value, which is visible to the
// same user's process list for the duration of the call; the vault payload
// itself never goes through this path.
type darwinKeyWrapper struct{}

func defaultKeyWrapper() osKeyWrapper {
	return darwinKeyWrapper{}
}

func (darwinKeyWrapper) Provider() string { return "keychain" }

func (darwinKeyWrapper) Available() bool {
	_, err := exec.LookPath("security")
	return err == nil
}

func (darwinKeyWrapper) Wrap(keyID string, dataKey []byte) ([]byte, error) {
	secret := base64.StdEncoding.EncodeToString(dataKey)
	command := exec.Command(
		"security", "add-generic-password", "-U",
		"-s", keychainService, "-a", keyID, "-w", secret,
	)
	if output, err := command.CombinedOutput(); err != nil {
		// Never include the command output: it can echo the arguments.
		_ = output
		return nil, errors.New("keychain store failed")
	}
	return nil, nil
}

func (darwinKeyWrapper) Unwrap(keyID string, _ []byte) ([]byte, error) {
	command := exec.Command(
		"security", "find-generic-password",
		"-s", keychainService, "-a", keyID, "-w",
	)
	output, err := command.Output()
	if err != nil {
		return nil, errors.New("keychain lookup failed")
	}
	secret := strings.TrimSpace(string(output))
	key, err := base64.StdEncoding.DecodeString(secret)
	if err != nil || len(key) != vaultKeyBytes {
		return nil, fmt.Errorf("keychain entry is not a %d-byte key", vaultKeyBytes)
	}
	return key, nil
}

func (darwinKeyWrapper) Delete(keyID string) error {
	command := exec.Command(
		"security", "delete-generic-password",
		"-s", keychainService, "-a", keyID,
	)
	if err := command.Run(); err != nil {
		return errors.New("keychain deletion failed")
	}
	return nil
}
