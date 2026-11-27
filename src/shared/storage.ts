/**
 * Storage entry point. The storage areas live in their own modules; this file
 * keeps the module path (`shared/storage`) importers already use.
 *
 * Managed policy is applied in `storage-settings.ts`: `loadSettings()` returns
 * the effective settings (managed > local > defaults) and `saveSettings()`
 * strips policy-locked fields. Do not replace this barrel with a local-only
 * settings reader — that would bypass enterprise policy.
 */
export * from './storage-settings';
export * from './storage-feedback';
export * from './storage-conversation';
