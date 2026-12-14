package siem

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"errors"
	"io"
	"math/big"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

type testPKI struct {
	caCert *x509.Certificate
	caKey  *ecdsa.PrivateKey
	caPEM  []byte
	caPool *x509.CertPool
	caFile string
}

func newTestPKI(t *testing.T) *testPKI {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatalf("generate CA key: %v", err)
	}
	tmpl := &x509.Certificate{
		SerialNumber:          big.NewInt(1),
		Subject:               pkix.Name{CommonName: "Privacy Guardrail Test CA"},
		NotBefore:             time.Now().Add(-time.Hour),
		NotAfter:              time.Now().Add(24 * time.Hour),
		KeyUsage:              x509.KeyUsageCertSign | x509.KeyUsageDigitalSignature,
		BasicConstraintsValid: true,
		IsCA:                  true,
	}
	der, err := x509.CreateCertificate(rand.Reader, tmpl, tmpl, &key.PublicKey, key)
	if err != nil {
		t.Fatalf("create CA: %v", err)
	}
	caCert, err := x509.ParseCertificate(der)
	if err != nil {
		t.Fatalf("parse CA: %v", err)
	}
	caPEM := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der})
	pool := x509.NewCertPool()
	pool.AddCert(caCert)
	caFile := filepath.Join(t.TempDir(), "ca.pem")
	if err := os.WriteFile(caFile, caPEM, 0o600); err != nil {
		t.Fatalf("write CA: %v", err)
	}
	return &testPKI{caCert: caCert, caKey: key, caPEM: caPEM, caPool: pool, caFile: caFile}
}

type issuedCert struct {
	certPEM []byte
	keyPEM  []byte
	cert    tls.Certificate
	leaf    *x509.Certificate
}

func (p *testPKI) issue(t *testing.T, cn string, notBefore, notAfter time.Time, usage x509.ExtKeyUsage, ips []net.IP) issuedCert {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatalf("generate key: %v", err)
	}
	tmpl := &x509.Certificate{
		SerialNumber: big.NewInt(time.Now().UnixNano()),
		Subject:      pkix.Name{CommonName: cn},
		NotBefore:    notBefore,
		NotAfter:     notAfter,
		KeyUsage:     x509.KeyUsageDigitalSignature,
		ExtKeyUsage:  []x509.ExtKeyUsage{usage},
		IPAddresses:  ips,
	}
	der, err := x509.CreateCertificate(rand.Reader, tmpl, p.caCert, &key.PublicKey, p.caKey)
	if err != nil {
		t.Fatalf("sign cert: %v", err)
	}
	leaf, err := x509.ParseCertificate(der)
	if err != nil {
		t.Fatalf("parse leaf: %v", err)
	}
	keyDER, err := x509.MarshalECPrivateKey(key)
	if err != nil {
		t.Fatalf("marshal key: %v", err)
	}
	issued := issuedCert{
		certPEM: pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der}),
		keyPEM:  pem.EncodeToMemory(&pem.Block{Type: "EC PRIVATE KEY", Bytes: keyDER}),
		leaf:    leaf,
	}
	issued.cert, err = tls.X509KeyPair(issued.certPEM, issued.keyPEM)
	if err != nil {
		t.Fatalf("key pair: %v", err)
	}
	return issued
}

// writeClientFiles persists a client certificate and key like the installer
// would under %ProgramData%\PrivacyGuardrail\pki.
func writeClientFiles(t *testing.T, issued issuedCert) (string, string) {
	t.Helper()
	dir := t.TempDir()
	certFile := filepath.Join(dir, "client.crt")
	keyFile := filepath.Join(dir, "client.key")
	if err := os.WriteFile(certFile, issued.certPEM, 0o600); err != nil {
		t.Fatalf("write cert: %v", err)
	}
	if err := os.WriteFile(keyFile, issued.keyPEM, 0o600); err != nil {
		t.Fatalf("write key: %v", err)
	}
	return certFile, keyFile
}

func startTLSServer(t *testing.T, pki *testPKI, requireClient bool, handler http.Handler) *httptest.Server {
	t.Helper()
	serverCert := pki.issue(t, "127.0.0.1", time.Now().Add(-time.Hour), time.Now().Add(time.Hour),
		x509.ExtKeyUsageServerAuth, []net.IP{net.ParseIP("127.0.0.1")})
	server := httptest.NewUnstartedServer(handler)
	server.TLS = &tls.Config{
		Certificates: []tls.Certificate{serverCert.cert},
		MinVersion:   tls.VersionTLS12,
	}
	if requireClient {
		server.TLS.ClientAuth = tls.RequireAndVerifyClientCert
		server.TLS.ClientCAs = pki.caPool
	}
	server.StartTLS()
	t.Cleanup(server.Close)
	return server
}

func TestSenderPostsNDJSONWithBearerAuthOverTLS(t *testing.T) {
	pki := newTestPKI(t)
	var gotBody, gotAuth, gotType string
	server := startTLSServer(t, pki, false, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		gotBody = string(body)
		gotAuth = r.Header.Get("Authorization")
		gotType = r.Header.Get("Content-Type")
		w.WriteHeader(http.StatusNoContent)
	}))

	send, err := NewSender(Config{Endpoint: server.URL, AuthMode: AuthModeBearer, AuthToken: "token", CAFile: pki.caFile})
	if err != nil {
		t.Fatalf("NewSender: %v", err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := send(ctx, [][]byte{[]byte(`{"id":1}`), []byte(`{"id":2}`)}); err != nil {
		t.Fatalf("send: %v", err)
	}
	if gotBody != "{\"id\":1}\n{\"id\":2}" {
		t.Fatalf("body = %q", gotBody)
	}
	if gotAuth != "Bearer token" {
		t.Fatalf("Authorization = %q", gotAuth)
	}
	if gotType != "application/x-ndjson" {
		t.Fatalf("Content-Type = %q", gotType)
	}
}

func TestSenderRejectsPlainHTTPAndEmptyEndpoint(t *testing.T) {
	for _, endpoint := range []string{"http://siem.example/ingest", "", "siem.example/ingest", "https://"} {
		_, err := NewSender(Config{Endpoint: endpoint, AuthToken: "t"})
		if err == nil {
			t.Fatalf("endpoint %q must be rejected", endpoint)
		}
		if kind := ErrorKindOf(err); kind != ErrConfigInvalid {
			t.Fatalf("endpoint %q: kind = %s, want %s", endpoint, kind, ErrConfigInvalid)
		}
	}
}

func TestSenderRequiresBearerToken(t *testing.T) {
	_, err := NewSender(Config{Endpoint: "https://siem.example/ingest", AuthMode: AuthModeBearer})
	if err == nil {
		t.Fatal("empty bearer token must be a config error, not an unauthenticated send")
	}
	if kind := ErrorKindOf(err); kind != ErrConfigInvalid {
		t.Fatalf("kind = %s, want %s", kind, ErrConfigInvalid)
	}
}

func TestSenderRejectsUnknownAuthMode(t *testing.T) {
	_, err := NewSender(Config{Endpoint: "https://siem.example/ingest", AuthMode: "MTLS", AuthToken: "t"})
	if err == nil || ErrorKindOf(err) != ErrConfigInvalid {
		t.Fatalf("unknown authMode must be config_invalid, got %v", err)
	}
}

func TestSenderRejectsRedirects(t *testing.T) {
	pki := newTestPKI(t)
	var target string
	server := startTLSServer(t, pki, false, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, target, http.StatusTemporaryRedirect)
	}))
	target = server.URL + "/elsewhere"

	send, err := NewSender(Config{Endpoint: server.URL, AuthMode: AuthModeBearer, AuthToken: "t", CAFile: pki.caFile})
	if err != nil {
		t.Fatalf("NewSender: %v", err)
	}
	err = send(context.Background(), [][]byte{[]byte(`{"id":1}`)})
	if err == nil {
		t.Fatal("redirect must not be followed")
	}
	if kind := ErrorKindOf(err); kind != ErrRedirect {
		t.Fatalf("kind = %s, want %s (%v)", kind, ErrRedirect, err)
	}
}

func TestSenderMTLSClientCertificate(t *testing.T) {
	pki := newTestPKI(t)
	client := pki.issue(t, "pg-host", time.Now().Add(-time.Hour), time.Now().Add(time.Hour),
		x509.ExtKeyUsageClientAuth, nil)
	certFile, keyFile := writeClientFiles(t, client)

	var peerCN string
	server := startTLSServer(t, pki, true, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.TLS != nil && len(r.TLS.PeerCertificates) > 0 {
			peerCN = r.TLS.PeerCertificates[0].Subject.CommonName
		}
		w.WriteHeader(http.StatusOK)
	}))

	send, err := NewSender(Config{
		Endpoint: server.URL,
		AuthMode: AuthModeMTLS,
		CertFile: certFile,
		KeyFile:  keyFile,
		CAFile:   pki.caFile,
	})
	if err != nil {
		t.Fatalf("NewSender: %v", err)
	}
	if err := send(context.Background(), [][]byte{[]byte(`{"id":1}`)}); err != nil {
		t.Fatalf("send: %v", err)
	}
	if peerCN != "pg-host" {
		t.Fatalf("server saw client CN %q, want pg-host", peerCN)
	}
}

func TestSenderMTLSRequiresCertFiles(t *testing.T) {
	_, err := NewSender(Config{Endpoint: "https://siem.example/ingest", AuthMode: AuthModeMTLS})
	if err == nil || ErrorKindOf(err) != ErrCertMissing {
		t.Fatalf("mtls without cert files must be cert_missing, got %v", err)
	}
	_, err = NewSender(Config{Endpoint: "https://siem.example/ingest", AuthMode: AuthModeMTLS, CertFile: "/nonexistent/client.crt", KeyFile: "/nonexistent/client.key"})
	if err == nil || ErrorKindOf(err) != ErrCertMissing {
		t.Fatalf("missing cert files must be cert_missing, got %v", err)
	}
}

func TestSenderRejectsExpiredClientCert(t *testing.T) {
	pki := newTestPKI(t)
	client := pki.issue(t, "pg-host", time.Now().Add(-2*time.Hour), time.Now().Add(-time.Hour),
		x509.ExtKeyUsageClientAuth, nil)
	certFile, keyFile := writeClientFiles(t, client)

	_, err := NewSender(Config{
		Endpoint: "https://siem.example/ingest",
		AuthMode: AuthModeMTLS,
		CertFile: certFile,
		KeyFile:  keyFile,
		CAFile:   pki.caFile,
	})
	if err == nil || ErrorKindOf(err) != ErrCertExpired {
		t.Fatalf("expired client cert must be cert_expired, got %v", err)
	}
}

func TestSenderRejectsUnknownServerCA(t *testing.T) {
	pki := newTestPKI(t)
	server := startTLSServer(t, pki, false, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	// A different CA means the pinned root does not match the server.
	other := newTestPKI(t)
	send, err := NewSender(Config{Endpoint: server.URL, AuthMode: AuthModeBearer, AuthToken: "t", CAFile: other.caFile})
	if err != nil {
		t.Fatalf("NewSender: %v", err)
	}
	err = send(context.Background(), [][]byte{[]byte(`{"id":1}`)})
	if err == nil || ErrorKindOf(err) != ErrCAUnknown {
		t.Fatalf("foreign CA must be ca_unknown, got %v", err)
	}
}

func TestSenderClassifiesHTTPStatus(t *testing.T) {
	pki := newTestPKI(t)
	status := http.StatusServiceUnavailable
	server := startTLSServer(t, pki, false, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Retry-After", "2")
		w.WriteHeader(status)
	}))
	makeSender := func() Sender {
		send, err := NewSender(Config{Endpoint: server.URL, AuthMode: AuthModeBearer, AuthToken: "t", CAFile: pki.caFile})
		if err != nil {
			t.Fatalf("NewSender: %v", err)
		}
		return send
	}

	err := makeSender()(context.Background(), [][]byte{[]byte(`{"id":1}`)})
	var sendErr *SendError
	if !errors.As(err, &sendErr) || sendErr.Kind != ErrHTTP5xx || !sendErr.Retryable {
		t.Fatalf("503 must be retryable http_5xx, got %v", err)
	}

	status = http.StatusUnauthorized
	err = makeSender()(context.Background(), [][]byte{[]byte(`{"id":1}`)})
	if !errors.As(err, &sendErr) || sendErr.Kind != ErrHTTP4xx || sendErr.Retryable {
		t.Fatalf("401 must be terminal http_4xx, got %v", err)
	}

	status = http.StatusTooManyRequests
	err = makeSender()(context.Background(), [][]byte{[]byte(`{"id":1}`)})
	if !errors.As(err, &sendErr) || sendErr.Kind != ErrHTTP429 || !sendErr.Retryable || sendErr.RetryAfter != 2*time.Second {
		t.Fatalf("429 must be retryable http_429 with Retry-After 2s, got %+v", sendErr)
	}
}

func TestParseRetryAfter(t *testing.T) {
	if got := parseRetryAfter("120"); got != 2*time.Minute {
		t.Fatalf("seconds form = %s", got)
	}
	if got := parseRetryAfter(""); got != 0 {
		t.Fatalf("empty = %s", got)
	}
	if got := parseRetryAfter("not-a-date"); got != 0 {
		t.Fatalf("garbage = %s", got)
	}
	when := time.Now().Add(time.Minute).UTC().Format(http.TimeFormat)
	if got := parseRetryAfter(when); got <= 0 || got > time.Minute {
		t.Fatalf("http-date form = %s", got)
	}
}

func TestErrorKindDefaultsToConnectForUnknownTransportErrors(t *testing.T) {
	err := classifyTransportError(errors.New("dial failed"))
	if err.Kind != ErrConnect || !err.Retryable {
		t.Fatalf("untyped transport error = %+v, want retryable connect", err)
	}
	if !strings.Contains(err.Error(), "connect") {
		t.Fatalf("error text = %q", err.Error())
	}
}
