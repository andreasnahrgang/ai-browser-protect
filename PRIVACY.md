# Privacy Policy

This privacy policy describes how **Privacy Guardrail** and **Privacy Guardrail Enterprise**
(the “Software”) process personal data, in accordance with Articles 13 and 14 of the EU General
Data Protection Regulation (GDPR).

Privacy Guardrail is a browser extension that helps you **detect, review, mark, replace, and
later restore** personal data in text *before* you paste it into supported large-language-model
(LLM) chat applications. It runs **locally in your browser**. It is an **assistive tool only and
does not guarantee** that all sensitive content will be detected, marked, or removed. You remain
responsible for reviewing text before you send it.

The Software does **not** anonymize data in a legal sense. It assists you in identifying and
substituting personal data; the result may still allow re-identification.

## 1. Controller (Verantwortlicher)

The controller responsible for the Software and this website within the meaning of Art. 4(7)
GDPR is:

Andreas Nahrgang
Delugstraße 9/4/4
1190 Wien, Austria
Email: andreas.nahrgang@gmail.com

See the [Impressum](IMPRESSUM.md) for the full legal notice.

## 2. Data Protection Contact

You can reach the controller for privacy and data-protection questions at:

Email: andreas.nahrgang@gmail.com

No data protection officer is appointed because the controller does not meet the thresholds of
Art. 37 GDPR.

## 3. Purposes of Processing

The Software processes data on your device for the following purposes:

- **Local detection** of personal data in text you paste or enter on supported sites.
- **Review and marking** of detected items so you can decide what to keep, replace, or ignore.
- **Replacement** of selected items with placeholders or synthetic substitutes.
- **Restoration** of original values in responses, where you have chosen to do so.
- **Storing your settings** and the **placeholder/value mappings** needed to perform the
  replacement and restoration you requested.

## 4. Legal Basis

- **Art. 6(1)(b) GDPR** (performance of a function you request): the Software processes the text
  you provide in order to carry out the detection, replacement, and restoration that you
  explicitly initiate.
- **Art. 6(1)(f) GDPR** (legitimate interests), where relevant: enabling you to reduce the amount
  of personal data you disclose to third-party AI services, and operating a functional, secure
  local tool. All processing remains local to your device, except the optional
  administrator-enabled, metadata-only SIEM export performed by the separately installed native
  host to a customer-configured endpoint (see §5).

Because the Software processes text locally on your end device and the controller does not
receive any of the processed content, the controller does not act as a controller over the
substance of the text you process. The optional host-side SIEM export goes only to a
customer-configured endpoint, never to the controller.

## 5. Recipients & Non-Transmission

The controller does **not** receive, store, or evaluate user content from the Software. In
particular, the Software does **not** transmit user content, prompts, responses, detection
results, placeholder mappings, identity-vault data, local feedback records/logs, or model input
to the controller or to controller-operated servers. There is no telemetry back-channel.

Voluntary reports you submit outside the Software, for example through GitHub Issues or by email
to `andreas.nahrgang@gmail.com`, are separate from extension operation and contain only what you
choose to send.

Privacy Guardrail does **not** include:

- telemetry
- analytics
- automatic remote feedback collection
- automatic crash report upload
- upload of clipboard content
- upload of prompts or responses
- upload of detected entities
- upload of identity maps or vault data
- upload of local feedback logs
- upload of model input

Detection runs in the browser using local deterministic recognizers and, where available, a
local AI/NER model packaged with the extension. Pasted text is **not** sent to any remote
inference service by the extension.

### Enterprise deployment components

The public build is a browser-only product. Enterprise builds add local deployment components.
None of them transmits prompts, responses, detected entities, vault contents, or rule patterns
to the controller or to any server operated by the controller.

**Custom HTTPS chat sites.** Enterprise administrators can list up to 20 additional custom HTTPS
chat hosts in managed policy (`customSites`, exact lowercase hostnames). Chrome does not grant
wildcard access: each exact origin must be granted by the user with a click in the options page,
after which the extension registers its bundled content scripts only for that origin. Custom
hosts use a generic adapter without site-specific DOM support, and removing a host from managed
policy deregisters it. The extension itself has no network egress for prompts, responses, or
detected entities on these sites either.

**Managed policy.** An administrator can deliver settings through Chrome's managed storage:
whether protection is enabled, sensitivity, `failClosed`, allow/block lists, Local AI options,
custom HTTPS hosts, and company detection rules, including an emergency kill switch. The
extension reads these values locally. Policy contains configuration, not user content. When a
setting is policy-controlled, it is locked in the UI.

An administrator can also place a signed policy bundle next to the NMH rules file. The NMH
verifies the Ed25519 signature, key ID, expiry, and rollback counter before returning it; the
extension validates the policy and applies it only when no Chrome managed policy is active. The
bundle contains configuration only, stays on the device, and is not sent to the controller. See
`docs/security/signed-policy.md`.

**Native messaging host (NMH).** An optional local helper, installed by an administrator,
provides signed and validated company rule bundles and can wrap the vault data key with the
operating-system keystore (DPAPI, Keychain, or libsecret). The fixed local host name is
`com.privacyguardrail.secrets` and its manifest allowlists only the Enterprise extension ID. If
the administrator configures an HTTPS rules URL in managed policy, the NMH downloads the signed
rule bundle and its detached signature from that customer-controlled endpoint; production builds
embed the trusted Ed25519 key and reject unsigned rules. The request carries no prompts,
responses, detected entities, vault data, or identifiers; the extension itself makes no network
request for rules. The extension and the NMH communicate only over Chrome native messaging on
the same device. The NMH exchanges only rules/policy/configuration, metadata status, content-free
audit metadata, and the 32-byte vault data key; it does not receive prompts, responses, detected
values, vault contents, or rule patterns. For OS unlock it receives only the 32-byte vault data
key and returns it after the OS keystore check.

**Audit log and SIEM forwarding.** The extension keeps a **local audit log** of event metadata,
on by default. It records event type, counts, setting names, rule identifiers, fixed
reason/error codes, timestamps, and HMAC-based pseudonymous actor/device identifiers. It never
records prompt text, responses, original PII values, synthetic values, or rule patterns. The log
is hash-chained and checked against an HMAC checkpoint. It stays on your device unless an
administrator explicitly enables the host-side SIEM export below.

**Fleet status snapshot.** When the NMH is installed, the extension sends a small metadata
snapshot to it after install, browser start, and each company-rule sync. The host writes the
snapshot to a per-user file under the user's application-data directory (for example
`%APPDATA%\PrivacyGuardrail\status.json` on Windows). The snapshot contains the extension and
host versions, whether managed policy is active, a policy change hash and counts, rule counts,
signature state, and sync timestamps. It contains no prompts, responses, detected entities,
original or synthetic values, vault data, URLs, rule patterns, or user/device identifiers. An
administrator's MDM tool may read the local file; nothing is transmitted to the controller or any
other server. See `docs/security/fleet-inventory.md`.

**Optional SIEM export.** The public store build has no SIEM forwarding and no incident reporter.
The Enterprise line provides an opt-in, metadata-only SIEM export, **default off**, enabled by
managed policy and performed by the separately installed native messaging host on the same
device (never by the browser extension itself and never to the controller). The host sends to
one customer-configured HTTPS endpoint using bearer-token or mTLS authentication; on first
enable, forwarding starts at the current audit head, so events logged earlier are not forwarded.
Only content-free audit metadata leaves the device; prompts, responses, detected values, vault
data, and rule patterns are never included. Host-side mTLS is implemented and tested in the
native messaging host (ADR 0021; audited 2026-12-22); CEF/OCSF formats are not implemented yet.
See ADR 0007, `docs/security/audit-log.md`, and `docs/security/siem-pilot.md`.

**What this means for the privacy policy.** Enterprise policy, custom HTTPS sites, the NMH, the
audit log, and the optional SIEM export do not create a data flow to the controller. They are
local configuration, local metadata, local IPC, or a customer-controlled export that an
administrator enables deliberately.

**Limited Use.** The use of information received from Google APIs will adhere to the Chrome Web Store User Data Policy, including the Limited Use requirements.

## 6. Clipboard Access

Because the Software works on text you copy and paste, this section describes precisely when
and how it accesses clipboard content.

**No clipboard permissions.** The Software's manifest requests neither the `clipboardRead` nor
the `clipboardWrite` browser permission. Those permissions are what would allow an extension to
read the clipboard's contents on demand. Without them, the Software only ever sees clipboard
text that the browser itself hands to the page during a copy or paste you perform, and only
writes to the clipboard when you click one of its buttons (see below). It cannot read your
clipboard in the background, on a schedule, or while you are on any other website.

**Where it runs.** The Software's page scripts are injected **only** on the supported chat sites
listed in §7: the four built-in sites (`chatgpt.com`, `chat.openai.com`, `claude.ai`,
`gemini.google.com`) and, in Enterprise builds, custom HTTPS hosts that an administrator listed
in managed policy and that you granted for that exact origin. On every other website, no
extension code runs at all and no clipboard content is accessible to it.

**When clipboard text is read.** On supported sites only, and only as part of an action you
perform yourself:

- **When you paste.** If you paste into the chat input field of a supported site, the extension
  reads the pasted text from the paste event itself (`ClipboardEvent.clipboardData`), which the
  browser hands to the page for that single event. Pastes into other fields on the page are
  ignored, as is pasted text shorter than 10 characters. The text is then processed locally for
  detection and presented to you for review.
- **When you copy.** If the **Intercept copy** setting is enabled, then when you copy text on a
  supported site the extension inspects the copied text for placeholders it inserted earlier, so
  that it can offer to restore the original values. It takes that text from the copy event or
  from the current page selection. To catch copies triggered by the website's own buttons, a
  small script on those sites also observes clipboard writes that the site itself makes and
  reports them to the extension. That script is part of the page scripts injected on those sites
  and is always present there; when interception is off, the extension discards what it reports
  without inspecting the text.

The Software does not poll or monitor the clipboard between these events. What it keeps
afterwards is limited to the local storage described in §9: the placeholder ↔ original-value
mappings needed for restoration, and, if you correct a detection while reviewing, that item's
text together with up to 20 characters of the surrounding text on either side, kept in the local
feedback log. Both stay on your device.

**When clipboard text is written.** The Software writes to the clipboard only when you click a
button it has put on the page, and only with text in which placeholders have been restored to
their original values. There are two such buttons: **Replace with originals** in the notification
shown after you copy, and **Copy** in the banner above a response that contains restored values.
If you do not click either, nothing is written. These writes require no clipboard permission
because they happen in the page in direct response to your click, in the same way a website's own
copy button works.

**How to switch it off.** The copy-side behavior is controlled by the **Intercept copy** setting.
Reviewing what you paste is controlled by the master protection toggle. With master protection
switched off, the Software no longer reviews what you paste, no longer inspects what you copy,
and stores nothing further. The page-world observer described above remains installed on the
supported sites, because it is part of the page scripts injected there, but nothing in the
extension acts on what it reports. What it reports travels only as a message within the page you
are already on; the text is not inspected, not stored, and never leaves your browser.

In every case, clipboard content is processed **locally in your browser**. As stated in §5, it is
never transmitted to the controller or to any server operated by the controller.

## 7. AI Services (ChatGPT, Claude, Gemini)

The Software supports use alongside third-party AI chat services, currently:

- ChatGPT (`chatgpt.com`, `chat.openai.com`)
- Claude (`claude.ai`)
- Gemini (`gemini.google.com`)
- Custom HTTPS hosts listed by managed policy (up to 20 exact lowercase hostnames after you grant
  access to each exact origin in the options page; custom hosts use a generic adapter)

Transmission of text to one of these providers happens **only when you yourself send** the
reviewed text in that service's chat interface. At that point the text leaves your browser and
is processed by the respective provider under **its own privacy terms and as its own
controller**. The Software does not send anything to these providers on your behalf; it only
helps you review text beforehand. Please consult each provider's privacy policy for how it
processes the data you submit.

## 8. Third-Country Transfers

The Software itself causes **no** transfer of personal data to third countries; nothing is
transmitted off your device by the Software. However, if you choose to submit text to an AI
service (see §7), that provider may process your submission in a third country under its own
terms. Any such transfer is governed by the provider, not by the controller or this Software.

## 9. Local Storage, Retention, and Deletion

The Software stores state in your browser's local extension storage (`chrome.storage.local`),
on your end device only. The following keys may be stored, each only as needed for the function
you use:

| Storage key | Contents | Why it is necessary |
| --- | --- | --- |
| `pg_settings` | Your preferences (categories, sensitivity, replacement mode, theme, Local AI options, allow/block lists) | To apply your chosen configuration |
| `pg_conversation_records` | The replacement placeholders used in a conversation, keyed by conversation URL. Placeholders only — no original values | To know which replacements may be restored on a given page |
| `pg_entity_maps` | Placeholder ↔ original-value mappings, keyed by conversation URL, written by versions up to 0.4.2 only. Kept so conversations from before the change still restore; never added to | To restore original values you replaced before this key was retired |
| `pg_identity_vault` | Identity vault entries (stable replacements for recurring identities), including the original values. When vault encryption is enabled, this value is an AES-256-GCM envelope instead of plaintext | To produce consistent replacements across pastes, and to restore originals |
| `pg_vault_dek` | The random vault data key, stored only in `chrome.storage.session` (memory, cleared when the browser session ends), never in `chrome.storage.local` | To decrypt the vault while it is unlocked and the browser session is active |
| `pg_feedback` | Local correction/feedback records: the corrected item's text, a short excerpt of the text around it, the detected and corrected category, and a timestamp (capped at the last 1000 entries) | To improve your local experience; never uploaded |
| `pg_system_check` | Result of the local system/compatibility check | To show whether Local AI can run on your device |
| `pg_audit_log` | Local, content-free audit events and their hash-chain checkpoint | To provide tamper-evident activity metadata for the user or administrator |
| `pg_audit_key` | Random HMAC key used to pseudonymize identifiers and protect the audit checkpoint | To detect audit-log tampering and keep identifiers pseudonymous |
| `pg_audit_identity` | Random local actor/device seeds that are HMAC'd into audit events | To give audit events stable pseudonymous identifiers without storing raw IDs |
| `pg_fleet_status` | Redacted version/policy/rule-sync/signature metadata for local diagnostics and the MDM snapshot | To keep local status available without user content |
| `pg_rule_hits` | Company-rule IDs and integer hit counts, plus an update timestamp | To show local rule diagnostics without storing matched text or patterns |

**Where it is stored:** locally in your browser profile, on your device. It is **not** collected
by the controller.

**With cross-session memory switched off:** no original values are written to local extension
storage at all. The placeholder ↔ original-value pairs needed to restore what you replaced are
held in `chrome.storage.session` instead, under `pg_conversation_records`. That area is cleared
by the browser when the browser session ends, so restoration survives a page reload and moving
between conversations, and nothing outlives the session.

### Vault encryption

Vault encryption is optional and off until you set a passphrase in the Vault card of the options
page. When enabled:

- The vault is encrypted with **AES-256-GCM**. A random 256-bit data key is generated per vault.
- The data key is wrapped with a key derived from your passphrase using **PBKDF2-SHA-256**
  (600,000 iterations, random salt). The passphrase itself is never stored.
- The wrapped key and the encrypted vault are stored as one envelope under `pg_identity_vault`
  in `chrome.storage.local`.
- The unwrapped data key is held in `chrome.storage.session` (memory only) while the vault is
  unlocked. It is cleared when you click **Lock now**, when the idle auto-lock fires (default
  15 minutes without vault activity; configurable, 0 disables), or when the browser session ends.
- If you enable **OS unlock**, the data key is additionally protected by the OS keystore through
  the native messaging host: DPAPI on Windows, Keychain on macOS, or libsecret on Linux. The
  passphrase remains a fallback. Disabling OS unlock, removing encryption, or resetting the vault
  deletes the OS-keystore entry.
- Content scripts on supported chat sites need the data key to read the vault for a paste. They
  run in an isolated world, and page scripts cannot access `chrome.storage`.

**There is no recovery key.** If you lose the passphrase and cannot unlock through the OS
keystore (for example on another machine or profile), the vault cannot be decrypted. Your only
option is **Reset vault**, which deletes the encrypted records. Export a plaintext JSON backup
before enabling encryption if the records matter, and treat that export as sensitive.

**What is not covered.** Encryption protects the vault at rest. While the vault is unlocked, any
code running in an extension context can use the data key. A compromised browser profile,
another extension with storage access, or a compromised operating system can read the vault while
it is unlocked. The export function writes plaintext by design.

**Deletion.** Clearing vault records or resetting the vault removes `pg_identity_vault` and clears
the session data key. Chrome storage does not guarantee a physical overwrite of the underlying
files; deletion removes the extension's reference. Exported files are outside the extension's
control.

**Audit retention.** The local audit log is metadata only. By default it keeps events for 90 days
and at most 10,000 entries; both values can be changed in the options page or locked by managed
policy. When an event is pruned or the log is cleared, the extension removes it from
`chrome.storage.local`; Chrome storage does not guarantee a physical overwrite. The audit HMAC key
and identity seeds are removed when the audit log is cleared. Audit exports are plain JSON files
created only when you click **Export JSON**; treat them as sensitive because they contain
pseudonymous activity metadata.

**Local-storage necessity (§ 25 TDDDG):** the Software uses `chrome.storage.local` only to
provide functions you explicitly request, including applying your settings, keeping
records of which placeholders a conversation used, maintaining stable local replacement
identities and the original values they stand for,
storing local correction records, showing the local system-compatibility result, and keeping a
content-free audit log. This local
storage is necessary for those requested extension functions. It is not used for tracking,
analytics, telemetry, advertising, or remote profiling.

**Retention:** data remains until **you** delete it, subject to the audit retention limits above.
There is no automatic upload and no
server-side copy. The feedback log is additionally capped at the most recent 1000 entries.

**How to delete it:**

- Clear placeholder mappings per conversation or for all conversations from the extension UI.
- Clear identity vault entries from the Vault card in the options page, or use **Reset vault** if
  the vault is locked and the passphrase is lost.
- Clear the local audit log from the Audit card in the options page.
- Clear the local feedback log from the options page.
- Reset settings from the options page.

**On uninstall or browser-profile deletion:** Chrome removes the extension's
`chrome.storage.local` data, so all of the above is deleted by the browser. On Windows, the native
host uninstaller also removes the per-user fleet status file. On macOS and Linux, delete
`~/Library/Application Support/PrivacyGuardrail/status.json` or
`~/.config/PrivacyGuardrail/status.json` if the host was installed manually.

## 10. Special Categories of Data (Art. 9 GDPR)

Depending on the text you choose to process, the Software may touch **special categories of
personal data** (Art. 9 GDPR) — for example data revealing health, religion, or similar. Any
such data is **processed locally on your device only** and is **not transmitted to the
controller**. You decide what text to process and what to send onward to an AI service.

## 11. Automated Decision-Making / Profiling

The Software does **not** carry out automated decision-making that produces legal effects or
similarly significantly affects you within the meaning of Art. 22 GDPR. Detection is **assistive
scoring** that surfaces suggestions for your review; it does not make decisions about a data
subject. The Software does not create profiles of users.

## 12. Your Rights

Under the GDPR you have the right to:

- **access** your personal data (Art. 15),
- **rectification** of inaccurate data (Art. 16),
- **erasure** (Art. 17),
- **restriction** of processing (Art. 18),
- **object** to processing (Art. 21),
- **data portability** (Art. 20).

Because data processed by the Software stays on your device and the controller holds none of it,
you can exercise most of these rights directly by viewing, editing, or deleting your local data
(see §9). For any request concerning the controller, contact the address in §1 and §2.

You also have the right to **lodge a complaint with a supervisory authority** (Art. 77 GDPR), in
particular in the EU member state of your residence, workplace, or the place of the alleged
infringement. The supervisory authority for Austria is the Österreichische Datenschutzbehörde
(DSB), Barichgasse 40–42, 1030 Wien, https://www.dsb.gv.at/.

## 13. Diagnostics & Training

User content and local feedback logs are **not used for training** by this project. The local
feedback log (§9) stays on your device and is never uploaded.

The only exception is when **you deliberately create and submit a sanitized sample outside the
Software** (for example, attaching a synthetic example to a report). That is your own,
deliberate action.

Any future diagnostic feature will be **described and assessed separately before it is
introduced**. This policy does not pre-authorize any future diagnostic data flow.

## 14. Public Support / GitHub Issues

Public support is handled via **GitHub Issues, which are public**. Anything you post there is
visible to anyone.

**Do not post** real personal data, confidential documents, real prompts or responses,
screenshots containing real data, secrets, or other sensitive content in GitHub Issues. Keep all
examples **synthetic or sanitized**.

The public source repository is
https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets.

## 15. Confidential Reporting

For sensitive security or privacy reports, contact **andreas.nahrgang@gmail.com** directly. Do
not use public GitHub Issues for sensitive reports. See [SECURITY.md](SECURITY.md) for what to
include.

## 16. Limits of Detection

Privacy Guardrail is **assistive only**. It does **not guarantee** complete detection, marking,
or removal of personal or sensitive data, and it is **not a compliance product**. Detection can
miss content or mis-flag content. Always review text yourself before sending it to any AI service.

## 17. Attribution and Upstream Project

Privacy Guardrail Enterprise builds on the open-source Privacy Guardrail project developed at
the German Research Center for Artificial Intelligence (DFKI), Data Science and its
Applications research department, under the Apache License 2.0. DFKI is credited as the upstream
author only. This Enterprise project is independent and does not claim that DFKI publishes,
sponsors, or endorses it. DFKI's own privacy policy and legal notice continue to apply to
DFKI's website, services, and upstream distribution.

## 18. Impressum

For the full legal notice (provider identification under § 5 DDG), see the
[Impressum](IMPRESSUM.md).
