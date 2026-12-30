Note for Chrome Web Store review: additional permissions in Privacy Guardrail Enterprise

Privacy Guardrail Enterprise is a separate listing built on the upstream Privacy Guardrail project by DFKI (commit 45fc25af4e12bb38cb2707049e5fadb743b470f3, Apache-2.0). The upstream consumer build uses the required permissions storage, offscreen, tabs, and alarms plus host permissions for four chat sites. The Enterprise build keeps those and adds only the manifest surface needed for customer-managed enterprise deployment:

• nativeMessaging (required, Enterprise only): talks to one fixed, customer-installed local helper named com.privacyguardrail.secrets. The helper is not in the Chrome Web Store package, its manifest allowlists only chrome-extension://kbjpjdaankeccmhcpkcleimcmhlahhlk/, and the extension uses chrome.runtime.sendNativeMessage only over the local pipe with Chrome native messaging framing (4-byte length prefix, 1 MiB cap).
• scripting (required, Enterprise only): used only in src/background/custom-sites.ts to register the extension's two bundled content scripts on custom chat hosts that an administrator lists in managed policy. It is never used for remote code and is never exercised without a policy-listed host and a user grant.
• optional_host_permissions: https://*/* (Enterprise only): declared capability, not granted at install. Chrome requires a user gesture to grant an origin, so the Options page requests one exact origin at a time via chrome.permissions.request. Managed policy can list at most 20 custom hosts. The extension never requests or receives a wildcard grant, and the user can revoke each grant.
• storage.managed_schema (Enterprise only): ships schemas/managed-policy.json to validate administrator configuration delivered through Chrome managed storage. Policy is configuration, not user content.

There is no activeTab permission, no clipboardRead or clipboardWrite, and no required <all_urls> host permission. Required host permissions remain limited to chatgpt.com, chat.openai.com, claude.ai, and gemini.google.com. Web-accessible resources are scoped to those four sites.

Bounded and safe behavior:
• The native host payloads are limited to rules, policy, and configuration; metadata status; content-free audit metadata; and a 32-byte vault data key for optional OS-keystore wrapping over the local pipe. The host never receives prompts, responses, detected entities, original or synthetic values, vault contents, or company rule patterns.
• The host may fetch signed JSON rule files from administrator-configured HTTPS URLs and read a signed JSON policy bundle from its local install directory, verifying Ed25519 signatures. Production builds embed the trusted public key and reject unsigned or tampered bundles. Remote rules are data, not JavaScript or executable code.
• Optional SIEM export is off by default. When an administrator enables it and installs the host, the host sends metadata-only audit events to a customer-configured HTTPS endpoint (bearer or host-side mTLS, never the provider). On first enable, forwarding starts at the current audit head; earlier events are not forwarded.
• The extension itself has no network egress for user content. The only runtime network primitive in extension code is a local packaged-asset HEAD probe in the offscreen NER path. Detection uses the packaged local WASM/ONNX model; there is no remote inference and no remote code.
• Core paste review works without the native host. Host-backed features (company rules sync, signed-policy sync, vault OS-keystore wrapping, audit anchoring, fleet status, SIEM export) are inert when the host is absent. Custom sites require managed policy plus a user-granted exact origin.
• The development-only eval/require fallback is removed; the packaged ONNX Runtime Web embind helper is rewritten at build time into an equivalent closure without dynamic code compilation, and the build fails if any emitted `.js`/`.mjs` asset contains `eval(` or `new Function(`. The Enterprise build scan found no `eval(` or `new Function(` in shipped dist JS/MJS. Content Security Policy remains "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'", where wasm-unsafe-eval is for the packaged WebAssembly detection core.

Least privilege:
• No publisher telemetry, no analytics, no user account system, and no paid license is required.
• The upstream public build remains separate so its smaller permission surface is not expanded for Enterprise-only features.
• Each Enterprise addition is gated by customer administration (managed policy or installed local host) and, for custom hosts, by an explicit per-origin user grant.

This note describes the technical permission surface and data flows. It is not a legal opinion and is not a guarantee that Chrome Web Store review will approve the item or that any deployment is compliant with any law or framework.
