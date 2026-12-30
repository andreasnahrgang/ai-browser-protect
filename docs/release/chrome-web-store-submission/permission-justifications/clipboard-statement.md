Supporting reviewer reply only; no clipboard permission is declared.

The extension requests neither the clipboardRead nor the clipboardWrite permission. It sees clipboard text only as part of a paste or copy event that the user performs on a supported chat site (or on a custom host the user explicitly granted), using the event's clipboard data and the current page selection. It does not poll, monitor, or read the clipboard in the background, on a schedule, or on arbitrary websites.

On paste into a supported chat composer, pasted text is processed locally for review. On copy, if the user enables the optional intercept-copy setting, the extension inspects the copied text for placeholders it inserted earlier so it can offer restoration. Clipboard writes happen only when the user clicks an extension button on the page, such as a restore/replace-with-originals action or a copy button above a response with restored values. No clipboard content is transmitted off-device by the extension.
