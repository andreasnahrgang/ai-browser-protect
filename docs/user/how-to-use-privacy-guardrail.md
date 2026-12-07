<!-- doc-face: external -->
# How To Use Privacy Guardrail

Privacy Guardrail reviews pasted text locally before it is inserted into a supported LLM chat page.

Supported beta sites:

- `chatgpt.com`
- `chat.openai.com`
- `claude.ai`
- `gemini.google.com`

## Page Status Chip

On every supported page a small status chip shows whether the page is protected:

| Status | Meaning |
|---|---|
| Protection active | The message box was found and detection is healthy |
| Reduced protection | Detection works, but Local AI is off or failed, memory is low, the chip is running on CPU, or the page's message box was only guessed |
| Not protected | The extension is disabled or the message box was not found; text pasted here is not reviewed |

Click the chip to expand or minimize the explanation. If the chip says the
message box was not found, reload the page. If that does not help, the site has
changed and the extension needs an update.

In a managed deployment, policy can set `failClosed` to block pastes into text
fields that cannot be verified. In that case the chip shows that the paste was
blocked.

## Paste Review

1. Copy text you want to paste.
2. Paste into a supported chat input.
3. If the paste is long enough to scan, Privacy Guardrail checks it locally.
4. Review the detected spans before insertion.
5. Keep the spans you want anonymized and ignore spans you do not want changed.
6. Confirm the reviewed paste.

When no supported span is found, the extension allows the paste without showing the full review overlay.

## Placeholders

Accepted spans are replaced with typed placeholders such as:

```text
[EMAIL_1]
[PERSON_1]
[CREDIT_CARD_1]
```

The placeholder map is stored locally so that supported responses can be restored later. Placeholder numbering is stable for the local identity vault where the same original value is reused.

## Ignoring Detections

The review UI lets you ignore a detection for the current paste when it is not sensitive in context. Ignored text is pasted unchanged.

In a managed deployment, spans from high-severity company rules may be locked
by policy: they stay selected and cannot be ignored in the review.

For repeated false positives, use the extension settings to add allowlist entries or adjust category sensitivity.

## Restoration

On supported chat pages, Privacy Guardrail watches model responses for placeholders and restores known originals locally where supported. Restoration depends on the local placeholder or vault record still being available. If the model rewrites a placeholder heavily, restoration may be incomplete.

## Canceling A Scan

If a scan is taking too long, use the cancel control. Depending on your settings, the extension may ask whether to paste the original text or drop the pending paste.

Privacy Guardrail is an assistive beta tool. Review the final text yourself before sending it.
