//go:build !windows && !darwin && !linux

package main

import "errors"

type unsupportedKeyWrapper struct{}

func defaultKeyWrapper() osKeyWrapper { return unsupportedKeyWrapper{} }

func (unsupportedKeyWrapper) Provider() string { return "unavailable" }

func (unsupportedKeyWrapper) Available() bool { return false }

func (unsupportedKeyWrapper) Wrap(string, []byte) ([]byte, error) {
	return nil, errors.New("OS keystore is not supported on this platform")
}

func (unsupportedKeyWrapper) Unwrap(string, []byte) ([]byte, error) {
	return nil, errors.New("OS keystore is not supported on this platform")
}

func (unsupportedKeyWrapper) Delete(string) error {
	return errors.New("OS keystore is not supported on this platform")
}
