// Verifies a built Bifrost plugin without importing Bifrost or the plugin.
//
// Usage: go run ./verify <path-to.so>
//
// Only the standard library is imported, so the verifier binary has no
// dependency graph in common with the plugin beyond the Go runtime itself.
package main

import (
	"fmt"
	"os"
	"plugin"
)

func main() {
	if len(os.Args) != 2 {
		fmt.Fprintln(os.Stderr, "usage: go run ./verify <plugin.so>")
		os.Exit(2)
	}
	handle, err := plugin.Open(os.Args[1])
	if err != nil {
		fmt.Fprintf(os.Stderr, "plugin.Open failed: %v\n", err)
		os.Exit(1)
	}
	for _, name := range []string{"GetName", "Cleanup", "PreRequestHook", "PreLLMHook", "PostLLMHook"} {
		if _, err := handle.Lookup(name); err != nil {
			fmt.Fprintf(os.Stderr, "missing symbol %s: %v\n", name, err)
			os.Exit(1)
		}
	}
	getName, err := handle.Lookup("GetName")
	if err != nil {
		os.Exit(1)
	}
	name, ok := getName.(func() string)
	if !ok {
		fmt.Fprintln(os.Stderr, "GetName has the wrong signature")
		os.Exit(1)
	}
	fmt.Printf("plugin ok: %s\n", name())
}
