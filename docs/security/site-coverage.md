# Site coverage and custom domains

Privacy Guardrail ships adapters for eight chat hosts. Managed policy can add
up to 20 custom hosts; Chrome requires the user to grant each origin once.

## Bundled sites

| Site | Hosts | Adapter |
|---|---|---|
| ChatGPT | `chatgpt.com`, `chat.openai.com` | site-specific |
| Claude | `claude.ai` | site-specific |
| Gemini | `gemini.google.com` | site-specific |
| Microsoft Copilot | `copilot.microsoft.com` | selector adapter |
| Perplexity | `www.perplexity.ai` | selector adapter |
| Mistral Le Chat | `chat.mistral.ai` | selector adapter |
| DeepSeek | `chat.deepseek.com` | selector adapter |

All eight are declared in `host_permissions`, both content-script entries, and
the web-accessible-resource matches. Exact-origin matching is unchanged:
`evil-chatgpt.com` and `sub.chatgpt.com` are not covered.

## Policy-provided custom hosts

```json
{
  "customSites": [
    "chat.example.com",
    "ai.example.org"
  ]
}
```

- Keys are exact lowercase hostnames, 20 maximum, unique.
- `customSites` is policy-controlled; the options page cannot add or remove
  entries.
- A policy host is appended to the effective curated URL list, so the page
  status and message validation treat it like a bundled site.
- The adapter is the generic selector adapter. Site-specific DOM support is not
  inferred for custom hosts.

### Access grant

Chrome does not let managed policy grant host permissions. The options page
shows each policy host with a **Grant access** button. The button calls
`chrome.permissions.request()` from the click, then asks the background to
register the content scripts for that exact origin. Reload the chat page once
after granting.

The background registers the same two scripts as the static sites:

- `content/content-script.js` in the isolated world,
- `content/clipboard-interceptor-page.js` in the main world.

Registration is repeated at startup, after policy changes, and after the
options page requests a sync. Removing a host from policy unregisters its
scripts at the next sync.

## Manifest surface

- `scripting` permission for dynamic registration.
- `optional_host_permissions: ["https://*/*"]` so the user can grant a custom
  origin.
- Static host permissions and content-script matches for the eight bundled
  sites.

The optional wildcard is not an automatic grant. Chrome still asks per origin,
and the extension only registers scripts for exact hosts listed by policy and
granted by the user.

## Limits

- **The grant is per origin and needs a user gesture.** A fully silent MDM
  rollout of arbitrary custom domains is not possible with Chrome's permission
  model. Use a bundled site or a custom enterprise package for zero-touch.
- **Generic adapter only.** A custom host gets the fallback selectors, not a
  site-specific adapter. A vendor redesign can degrade to the fail-closed path.
- **Exact host only.** No wildcards, subdomains, paths, or ports.
- **Policy controls the list.** A local user cannot add a site.
- **Selectors are best-effort.** Bundled adapters can rot when a vendor changes
  its DOM; the generic fallback and fail-closed status remain.
- **No network or page-content changes.** Registration only injects the local
  content scripts.

## Tests

- `tests/content/new-site-adapters.test.ts` — each new adapter finds its
  composer and response container from a fixture.
- `tests/background/custom-sites.test.ts` — granted hosts register, ungranted
  hosts do not, stale registrations are removed, built-in hosts are skipped.
- `tests/background/message-validation.test.ts` — granted custom hosts are
  accepted as content senders.
- `tests/shared/managed-policy.test.ts` — custom-site list validation.
- `tests/scripts/extension-permissions.test.js` — manifest permission surface,
  including `scripting` and the optional host wildcard.
