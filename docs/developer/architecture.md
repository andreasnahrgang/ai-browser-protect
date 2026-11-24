# Architecture and import direction

The extension is split by runtime context, and the dependency direction follows
the context boundary. ESLint enforces the arrows below via
`no-restricted-imports` in `eslint.config.js`; add the rule there before adding
an exception.

| Layer | Role | May import |
|-------|------|------------|
| `src/shared/` | Protocol, detection, persistence, local-AI status and warm-up policy, logging, design tokens, project links. Leaf layer. | Only `src/shared/` |
| `src/background/` | Service worker: entry/routing plus the `company-secrets/` and `offscreen-documents/` role packages | `src/shared/` |
| `src/offscreen/` | Detection document. Internal backend, never a UI peer. | `src/shared/` |
| `src/system-check/` | Ephemeral system-check document (memory and WebGPU signals). Internal backend, never a UI peer. | `src/shared/` |
| `src/content/` | Isolated-world scripts injected into supported pages, including the in-page widgets in `src/content/ui/` and their content-only helpers in `src/content/ui/shared/` | `src/shared/`, `src/ui/shared/` |
| `src/ui/` | Cross-surface Shadow-DOM components in `shared/components/` (logos, card chrome, toggle, segmented), used by content, popup and options | `src/shared/` |
| `src/popup/`, `src/options/` | Independent extension surfaces; they use `src/ui/shared/components/` only | `src/shared/`, `src/ui/shared/` |

Rules that follow from the table:

- `src/shared` never imports a browser or UI layer. If shared code needs page
  behaviour, the caller passes it in.
- In `src/background/`, a multi-module capability is a role package
  (`company-secrets/`), while a single service module stays at the root beside
  the entry (`supported-page.ts` for the URL rule,
  `supported-page-activity.ts` for the record and
  `supported-page-activity-handler.ts` for its message handler,
  `settings-transitions.ts`). One single-module package is allowed: a package of
  one is right when the module owns a distinct browser resource rather than a
  piece of logic, which is why `offscreen-documents/offscreen-lifecycle.ts` sits
  in a package of its own instead of the root. The background's
  `offscreen-documents/` package is not the `src/offscreen/` context: the
  context is the detection document itself, the package is the background-owned
  lifecycle that drives it.
- Company Secrets follows that split. The Go host is outside the TypeScript
  layers: it resolves `packs/current.json` and returns enabled rules over native
  messaging. Inside the background package, `host-client.ts` owns the single
  native-messaging seam, `company-secrets-sync.ts` owns pack interpretation,
  cache and fail-closed transitions, `company-secrets-rules.ts` owns the rule
  set the wasm pipeline should be running and its coalesced push,
  `company-secrets-status.ts` owns the persisted content-free status, and
  `company-secrets-runtime.ts` wires the capability into the worker. The pure
  contract and policy — pack schema, legacy normalization, structural
  validation, limits, and status normalization — live in
  `src/shared/company-secrets/`. UI surfaces read status and rule summaries;
  they never receive pasted text or matched values from this path.
- Inside `src/shared`, `protocol/` is the contract leaf. It owns the wire
  shapes and the plumbing that carries them: the typed send/receive helpers
  (`runtime-transport.ts`), the ok/error envelope every round trip shares
  (`status-read.ts`), and the two classifiers those helpers need
  (`error-message.ts`, `transient-errors.ts`). `persistence/` may import
  `protocol/`, `detection/` may import both, and `persistence/` never imports
  `detection/`. Shared helpers sit in their owning subdirectory rather than at
  the root: `persistence/synthetic-pool.ts` backs both the identity vault and
  the popup's self-test sample, `local-ai/` holds the model status and warm-up
  policy the offscreen document and the UI surfaces both read, `company-secrets/`
  holds the pure pack and status policy (pack identity, limits, and the
  content-free status record) that the background writes and the UI renders,
  and `styles/` carries the design tokens every surface styles itself with.
  The company-secrets domain may import protocol and other shared leaves;
  detection and persistence may depend on it, never the reverse. Two root
  exceptions stay at the root because every layer consumes them: `logging.ts`
  and `text-offsets.ts` (generic UTF-8 byte-offset conversion used by the
  offscreen pipeline, the overlay, review spans and the benchmark harness).
  `project-links.ts` also stays at the root, but it is a UI-facing contract
  rather than an every-layer helper: the popup, the options page and the
  content overlay import the canonical repository and policy links from it,
  while the background, offscreen and system-check documents never do.
  Because ESLint merges a narrower `files` block over its
  parent, the `protocol/` and `persistence/` blocks build on
  `SHARED_LEAF_FORBIDDEN` instead of listing only their own edge — a sub-layer
  block narrows what its directory may import, never lifts the `src/shared`
  leaf rule. `tests/release/import-direction.test.ts` resolves the real config
  and fails if a sub-layer stops covering every parent restriction.
- `src/shared/protocol/` also owns the policy every context evaluates against
  the same wire data: sender authorization (`message-authorization.ts`),
  request, span and allowlist validation (`message-validation.ts`,
  `pii-span-validation.ts`, `allowlist-validation.ts`), compatibility policy
  (`system-compatibility-policy.ts`), and the NER catalog and runtime state
  (`ner-catalog.ts`, `ner-runtime-state.ts`). The validation, catalog and
  policy modules stay pure — no `chrome`, storage or DOM access — so the
  background, offscreen document, content script and UI surfaces share one rule
  instead of each re-deriving it. Sender authorization is the one module here
  that needs runtime state: deciding who sent a message reads
  `chrome.runtime.id` and the sender's URL, and that decision is exactly what
  every context must apply identically. Policy beyond that stays with the layer
  that owns the state it needs.
- `src/shared/detection/review-spans.ts` owns review-span preparation,
  including the allowlist suppression and blocklist injection that turn raw
  detector output into the set the overlay reviews. `feedback.ts` owns only the
  adaptive threshold adjustments learned from the feedback log, matching its
  name.
- Constants follow the same owner rule as code. `src/shared/protocol/constants.ts`
  holds the values two or more contexts read — the input bounds, the offscreen
  document URLs and `DEFAULT_SETTINGS`. A value only one surface reads lives
  with it: content timings in `src/content/constants.ts`, the Local AI activity
  window and heartbeat in `src/shared/local-ai/activity-window.ts`, tenant
  bounds in `src/shared/protocol/company-secrets.ts`, and the detection
  tombstone TTL in `src/shared/detection/detection-tombstones.ts`.
- Content scripts reach privileged work through runtime messages; they do not
  import `src/background`. The background classifies every request sender in
  `src/shared/protocol/message-authorization.ts`.
- Inside `src/content/`, the role packages run inward and a module never imports
  back toward the entry:
  - `src/content/site-adapters/` is the selector leaf: per-site adapters and
    descriptor types, dependent on `src/shared` only.
  - `src/content/ui/` is the widget leaf: overlays, banners, indicators and the
    content-only helpers and styles in `src/content/ui/shared/`. Widgets render
    what they are given; they do not read page state.
  - `src/content/interception/` owns the paste, copy and clipboard triggers; it
    may use `site-adapters/` and `ui/`. One module in it is an exception:
    `clipboard-interceptor-page.ts` is the MAIN-world page patch, injected into
    the page's own world where no `chrome` API exists, so it imports no content
    subpackage and no browser-layer module — only the chrome-free shared leaves
    it needs (`src/shared/logging.ts` and
    `src/shared/protocol/clipboard-intercept.ts`).
  - `src/content/conversation/` owns transcript reading, banner anchors and the
    conversation session manager that scopes detection to one conversation; it
    may use `site-adapters/` and `ui/`.
  - `src/content/session/` is the orchestrator the content-script entry boots:
    it wires interception, conversation state, status reads and widgets
    together and may use all four packages above.

  `src/content/site-adapters/` never imports `conversation/`, `interception/`,
  `session/` or `ui/`; `src/content/ui/` imports none of the three runtime
  packages and no `site-adapters/`; `conversation/` and `interception/` never
  import `session/` or each other.
  Each restriction is a `files` block in `eslint.config.js` built on the
  content rules, so a subpackage block narrows its directory without lifting
  the background/message boundary.
- The popup and options page do not import each other. Presentation they share
  with every surface lives in `src/ui/shared/components/`, and the design tokens
  every surface styles itself with live in `src/shared/styles/`. Helpers used by
  one surface live inside that surface: the content-only widget helpers and
  shadow-DOM styles sit in `src/content/ui/shared/`, and the options date
  formatter in `src/options/format-date.ts`. ESLint rejects `src/content` from
  both surfaces, so a content-only helper cannot leak into a page bundle.
  Shared logic lives in `src/shared`.
- Offscreen documents accept work only from the background (`background`
  caller class), so a popup request cannot run beside the background's
  forwarded copy.
- The offscreen and system-check documents are peer backends: each is driven by
  the background and imports `src/shared` only, never the other. Logic they
  both need belongs in `src/shared`.
- Chrome permits one offscreen document per extension. `src/background/offscreen-documents/offscreen-lifecycle.ts`
  is the only module that creates or closes it: `withDetectionOperation` runs
  detection against the persistent document, `withExclusiveOffscreen` swaps in
  the ephemeral system-check document and closes it before detection resumes,
  and the system check is single-flight so concurrent content sessions share
  one collection.
