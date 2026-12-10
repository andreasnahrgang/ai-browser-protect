/**
 * Scan policy and the metadata boundary of the extension.
 *
 * `toFindings` is the only place where engine spans turn into extension
 * output: the matched value (`span.text`) is dropped there, exactly like the
 * MCP server's `toMetadataFindings`. Everything else in this module is pure
 * sizing/path logic so it can be tested without an editor.
 */
import type { PiiSpan } from '../../src/shared/message-types';
import {
  McpFinding,
  Utf16Span,
  countByType,
  maxSeverity,
  toMetadataFindings,
} from '../../mcp-server/src/findings';

/** Size cap per document; also the workspace per-file byte cap (1 MiB). */
export const MAX_FILE_BYTES = 1024 * 1024;
/** Documents/files one workspace scan looks at. */
export const MAX_WORKSPACE_FILES = 200;
/** Wall-clock budget for one workspace scan before it reports `partial`. */
export const WORKSPACE_BUDGET_MS = 10_000;
/** Path segments never scanned (findFiles already honours .gitignore). */
export const EXCLUDED_SEGMENTS = ['node_modules', '.git', 'out', 'dist'];

export interface DocLike {
  uri: { scheme: string; fsPath: string };
  getText(): string;
}

export type ScanSkipReason = 'scheme' | 'excluded-path' | 'size' | 'binary';

export interface ScanDecision {
  scan: boolean;
  reason?: ScanSkipReason;
}

export function isExcludedPath(fsPath: string): boolean {
  return fsPath
    .split(/[\\/]+/)
    .some((segment) => EXCLUDED_SEGMENTS.includes(segment));
}

/** NUL bytes in decoded text mark non-source files (images, archives, UTF-16 blobs). */
export function looksBinary(text: string): boolean {
  return text.includes('\u0000');
}

/**
 * Whether a document is in scope. `getText().length` stands in for the byte
 * size: it is UTF-16 units, so non-ASCII documents pass the cap slightly
 * earlier than their byte size would require — never later.
 */
export function scanDecision(document: DocLike): ScanDecision {
  if (document.uri.scheme !== 'file') return { scan: false, reason: 'scheme' };
  if (isExcludedPath(document.uri.fsPath)) return { scan: false, reason: 'excluded-path' };
  const text = document.getText();
  if (text.length > MAX_FILE_BYTES) return { scan: false, reason: 'size' };
  if (looksBinary(text)) return { scan: false, reason: 'binary' };
  return { scan: true };
}

/** Engine spans (UTF-8 byte offsets) → metadata-only findings (UTF-16 offsets). */
export function toFindings(spans: PiiSpan[], units: Utf16Span[]): McpFinding[] {
  return toMetadataFindings(spans).map((finding, index) => {
    const at = units[index];
    return at ? { ...finding, start: at.start, end: at.end } : finding;
  });
}

export interface ScanSummary {
  files: number;
  findings: number;
  by_type: Record<string, number>;
  maxSeverity: string | null;
  partial: boolean;
  skipped: number;
}

/** Aggregates findings for the output channel. Counts and types only. */
export function buildSummary(
  findings: McpFinding[],
  meta: { files: number; skipped: number; partial: boolean }
): ScanSummary {
  return {
    files: meta.files,
    findings: findings.length,
    by_type: countByType(findings),
    maxSeverity: maxSeverity(findings),
    partial: meta.partial,
    skipped: meta.skipped,
  };
}
