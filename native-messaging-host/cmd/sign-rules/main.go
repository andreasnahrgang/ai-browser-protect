// Command sign-rules signs a company-secrets rules file with Ed25519.
//
// The private seed is supplied through -key or PG_RULES_SIGNING_KEY as a
// 32-byte base64 value. The host embeds one or more matching public keys via
// ldflags.
package main

import (
	"crypto/ed25519"
	"encoding/base64"
	"flag"
	"fmt"
	"io"
	"os"

	rules "privacyguardrail/native-messaging-host/rules"
)

func main() {
	if err := run(os.Args[1:], os.Stdout, os.Stderr); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(args []string, stdout, stderr io.Writer) error {
	flags := flag.NewFlagSet("sign-rules", flag.ContinueOnError)
	flags.SetOutput(stderr)

	input := flags.String("in", "", "path to company-secrets.json")
	output := flags.String("out", "", "signature output path (default <in>.sig)")
	key := flags.String("key", os.Getenv("PG_RULES_SIGNING_KEY"), "base64 Ed25519 seed")
	printPublicKey := flags.Bool("print-public-key", false, "print the public key and exit")
	printKeyID := flags.Bool("print-key-id", false, "print the key ID and exit")
	legacy := flags.Bool("legacy", false, "write the legacy bare-base64 signature format")

	if err := flags.Parse(args); err != nil {
		return err
	}
	if *key == "" {
		return fmt.Errorf("-key or PG_RULES_SIGNING_KEY is required")
	}
	seed, err := base64.StdEncoding.DecodeString(*key)
	if err != nil {
		return fmt.Errorf("key is not valid base64: %w", err)
	}
	if len(seed) != ed25519.SeedSize {
		return fmt.Errorf("key has %d bytes, expected %d", len(seed), ed25519.SeedSize)
	}
	privateKey := ed25519.NewKeyFromSeed(seed)
	publicKey := privateKey.Public().(ed25519.PublicKey)

	if *printPublicKey {
		fmt.Fprintln(stdout, base64.StdEncoding.EncodeToString(publicKey))
	}
	if *printKeyID {
		fmt.Fprintln(stdout, rules.KeyID(publicKey))
	}
	if *printPublicKey || *printKeyID {
		return nil
	}

	if *input == "" {
		return fmt.Errorf("-in is required")
	}
	if *output == "" {
		*output = *input + ".sig"
	}

	data, err := os.ReadFile(*input)
	if err != nil {
		return fmt.Errorf("read %s: %w", *input, err)
	}

	signature := ed25519.Sign(privateKey, data)
	encoded := base64.StdEncoding.EncodeToString(signature) + "\n"
	if !*legacy {
		encoded = rules.FormatSignature(rules.KeyID(publicKey), signature)
	}
	if err := os.WriteFile(*output, []byte(encoded), 0o600); err != nil {
		return fmt.Errorf("write %s: %w", *output, err)
	}

	fmt.Fprintf(stdout, "signed %s -> %s\n", *input, *output)
	return nil
}
