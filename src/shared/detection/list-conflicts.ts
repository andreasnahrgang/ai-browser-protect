import type { AllowlistEntry, BlocklistEntry, Settings } from '../protocol/settings-types';

type ListEntry = AllowlistEntry | BlocklistEntry;

export function normalizeListPattern(pattern: string): string {
  return pattern.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

export function findConflictingPattern(pattern: string, entries: ListEntry[]): string | null {
  const normalized = normalizeListPattern(pattern);
  const conflict = entries.find((entry) => normalizeListPattern(entry.pattern) === normalized);
  return conflict?.pattern ?? null;
}

export type AppendAllowlistResult =
  | { status: 'added'; entry: AllowlistEntry; allowlist: AllowlistEntry[] }
  | { status: 'conflict'; conflict: string }
  | { status: 'empty' };

/**
 * Validate and build one allowlist entry. Both the detection overlay (source
 * 'detection') and the options page (source 'manual') go through here so the
 * trim rule, the blocklist conflict check, and the entry shape stay identical
 * no matter where the user accepts a value.
 */
export function appendAllowlistEntry(
  lists: Pick<Settings, 'allowlist' | 'blocklist'>,
  rawText: string,
  source: AllowlistEntry['source'],
): AppendAllowlistResult {
  const pattern = rawText.trim();
  if (!pattern) return { status: 'empty' };

  const conflict = findConflictingPattern(pattern, lists.blocklist);
  if (conflict) return { status: 'conflict', conflict };

  const entry: AllowlistEntry = { pattern, scope: 'any', addedAt: Date.now(), source };
  return { status: 'added', entry, allowlist: [...lists.allowlist, entry] };
}

export function allowlistConflictMessage(conflict: string): string {
  return `"${conflict}" is already on the blocklist. Remove it there before adding it to the allowlist.`;
}
