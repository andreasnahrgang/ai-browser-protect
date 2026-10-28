// The native messaging host is standard-library only; this module exists so
// that `go build .` / `go vet ./...` work without naming main.go explicitly
// (a bare `go build` fails with "cannot find main module" otherwise).
module github.com/privacyguardrail/company-secrets-host

go 1.22
