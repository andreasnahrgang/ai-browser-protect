//go:build windows

package main

import (
	"errors"
	"fmt"
	"runtime"
	"syscall"
	"unsafe"
)

const cryptProtectUIForbidden = 0x1

var (
	crypt32              = syscall.NewLazyDLL("crypt32.dll")
	kernel32             = syscall.NewLazyDLL("kernel32.dll")
	procCryptProtectData = crypt32.NewProc("CryptProtectData")
	procCryptUnprotect   = crypt32.NewProc("CryptUnprotectData")
	procLocalFree        = kernel32.NewProc("LocalFree")
)

type dataBlob struct {
	cbData uint32
	pbData *byte
}

// windowsKeyWrapper uses DPAPI. The encrypted blob is stored by the extension
// in the vault envelope; DPAPI ties it to the current Windows user (and,
// without CRYPTPROTECT_LOCAL_MACHINE, to the machine/user profile).
type windowsKeyWrapper struct{}

func defaultKeyWrapper() osKeyWrapper {
	return windowsKeyWrapper{}
}

func (windowsKeyWrapper) Provider() string { return "dpapi" }

func (windowsKeyWrapper) Available() bool { return true }

func blobFrom(data []byte) dataBlob {
	if len(data) == 0 {
		return dataBlob{}
	}
	return dataBlob{cbData: uint32(len(data)), pbData: &data[0]}
}

// dpapiProtect wraps with the optional entropy bound to the keyID, so a blob
// cannot be moved to another vault/keyID even on the same Windows user.
func dpapiProtect(keyID string, data []byte) ([]byte, error) {
	in := blobFrom(data)
	entropyBytes := []byte(keyID)
	entropy := blobFrom(entropyBytes)
	description, _ := syscall.UTF16PtrFromString("Privacy Guardrail vault key")

	var out dataBlob
	result, _, callErr := procCryptProtectData.Call(
		uintptr(unsafe.Pointer(&in)),
		uintptr(unsafe.Pointer(description)),
		uintptr(unsafe.Pointer(&entropy)),
		0,
		0,
		uintptr(cryptProtectUIForbidden),
		uintptr(unsafe.Pointer(&out)),
	)
	runtime.KeepAlive(data)
	runtime.KeepAlive(entropyBytes)
	if result == 0 {
		return nil, fmt.Errorf("dpapi protect failed: %w", callErr)
	}
	defer procLocalFree.Call(uintptr(unsafe.Pointer(out.pbData)))
	return append([]byte(nil), unsafe.Slice(out.pbData, out.cbData)...), nil
}

func dpapiUnprotect(keyID string, wrapped []byte) ([]byte, error) {
	if len(wrapped) == 0 {
		return nil, errors.New("dpapi wrapped key is empty")
	}
	in := blobFrom(wrapped)
	entropyBytes := []byte(keyID)
	entropy := blobFrom(entropyBytes)

	var out dataBlob
	result, _, callErr := procCryptUnprotect.Call(
		uintptr(unsafe.Pointer(&in)),
		0,
		uintptr(unsafe.Pointer(&entropy)),
		0,
		0,
		uintptr(cryptProtectUIForbidden),
		uintptr(unsafe.Pointer(&out)),
	)
	runtime.KeepAlive(wrapped)
	runtime.KeepAlive(entropyBytes)
	if result == 0 {
		return nil, fmt.Errorf("dpapi unprotect failed: %w", callErr)
	}
	defer procLocalFree.Call(uintptr(unsafe.Pointer(out.pbData)))
	key := append([]byte(nil), unsafe.Slice(out.pbData, out.cbData)...)
	if len(key) != vaultKeyBytes {
		return nil, errors.New("dpapi returned an unexpected key length")
	}
	return key, nil
}

func (windowsKeyWrapper) Wrap(keyID string, dataKey []byte) ([]byte, error) {
	return dpapiProtect(keyID, dataKey)
}

func (windowsKeyWrapper) Unwrap(keyID string, wrapped []byte) ([]byte, error) {
	return dpapiUnprotect(keyID, wrapped)
}

// Delete is a no-op on Windows: the wrapped blob lives in the extension's
// envelope, and dropping the envelope is the deletion.
func (windowsKeyWrapper) Delete(string) error { return nil }
