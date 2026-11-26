// Command sign-rules signs a company-secrets rules file with Ed25519.
//
// The private seed is supplied through -key or PG_RULES_SIGNING_KEY as a
// 32-byte base64 value. The host embeds the matching public key via ldflags.
package main

import (
	"crypto/ed25519"
	"encoding/base64"
	"flag"
	"fmt"
	"os"
)

func main() {
	input := flag.String("in", "", "path to company-secrets.json")
	output := flag.String("out", "", "signature output path (default <in>.sig)")
	key := flag.String("key", os.Getenv("PG_RULES_SIGNING_KEY"), "base64 Ed25519 seed")
	printPublicKey := flag.Bool("print-public-key", false, "print the public key and exit")
	flag.Parse()

	if *key == "" {
		fail("-key or PG_RULES_SIGNING_KEY is required")
	}
	seed, err := base64.StdEncoding.DecodeString(*key)
	if err != nil {
		fail("key is not valid base64: %v", err)
	}
	if len(seed) != ed25519.SeedSize {
		fail("key has %d bytes, expected %d", len(seed), ed25519.SeedSize)
	}
	privateKey := ed25519.NewKeyFromSeed(seed)
	publicKey := privateKey.Public().(ed25519.PublicKey)

	if *printPublicKey {
		fmt.Println(base64.StdEncoding.EncodeToString(publicKey))
		return
	}

	if *input == "" {
		fail("-in is required")
	}
	if *output == "" {
		*output = *input + ".sig"
	}

	data, err := os.ReadFile(*input)
	if err != nil {
		fail("read %s: %v", *input, err)
	}

	signature := ed25519.Sign(privateKey, data)
	encoded := base64.StdEncoding.EncodeToString(signature) + "\n"
	if err := os.WriteFile(*output, []byte(encoded), 0o600); err != nil {
		fail("write %s: %v", *output, err)
	}

	fmt.Printf("signed %s -> %s\n", *input, *output)
}

func fail(format string, args ...any) {
	fmt.Fprintf(os.Stderr, format+"\n", args...)
	os.Exit(1)
}
