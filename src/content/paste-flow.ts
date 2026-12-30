import {
  PasteInterceptor,
  type CanceledPasteDecision,
  type ComposerMatch,
} from './paste-interceptor';
import type { SiteAdapter } from './site-adapters/adapter-interface';
import { ScanningIndicator } from '../ui/scanning-indicator/scanning-indicator';
import { showIndicator } from './page-indicator';
import { NO_PII_INDICATOR_MS } from '../shared/constants';
import { PRODUCT_NAME } from '../shared/build-flags';
import type { CellScanResult, PiiSpan, Settings } from '../shared/message-types';
import type { ParsedTable } from './structured/table-parser';

export type PasteFlowDeps = {
  adapter: SiteAdapter;
  getSettings: () => Settings;
  onPiiDetected: (text: string, spans: PiiSpan[], timings?: { totalMs: number }) => void;
  /** Structured paste (ADR 0012): parsed table plus per-cell scan results. */
  onTableDetected: (
    table: ParsedTable,
    cells: CellScanResult[],
    complete: boolean,
    timings?: { totalMs: number },
  ) => void;
  /** Visible label for a plain-text fallback; never silent (ADR 0012 §6). */
  onTableFallback?: (message: string) => void;
  /** Visible warning for an unscanned file/image drop (WP-13). */
  onFileDropWarning?: (fileCount: number) => void;
  onComposerLookup: (match: ComposerMatch) => void;
  waitForReady: () => Promise<void>;
  onBypassBlocked: (kind: 'drop' | 'ime' | 'detection-error') => void;
  onBypassWarned: (kind: 'drop' | 'ime' | 'detection-error') => void;
  onFailClosedBlocked: () => void;
  onExplicitCancelDecision: () => Promise<CanceledPasteDecision>;
};

export type PasteFlow = {
  interceptor: PasteInterceptor;
};

export function createPasteFlow(deps: PasteFlowDeps): PasteFlow {
  let scanningIndicator: ScanningIndicator | null = null;

  const interceptor = new PasteInterceptor(deps.adapter, {
    onAnalyzing: () => {
      scanningIndicator?.stop();
      scanningIndicator = new ScanningIndicator(deps.getSettings().theme, () => {
        interceptor.cancelActiveDetection();
      });
      scanningIndicator.start();
    },

    onNoPii: (text) => {
      scanningIndicator?.stop();
      scanningIndicator = null;
      showIndicator('\u2713 No personal data found', NO_PII_INDICATOR_MS);
      interceptor.pasteOriginal(text);
    },

    onPiiDetected: (text, spans, timings) => {
      scanningIndicator?.stop();
      scanningIndicator = null;
      deps.onPiiDetected(text, spans, timings);
    },

    onTableDetected: (table, cells, complete, timings) => {
      scanningIndicator?.stop();
      scanningIndicator = null;
      deps.onTableDetected(table, cells, complete, timings);
    },

    onTableFallback: (message) => deps.onTableFallback?.(message),

    onFileDropWarning: (fileCount) => deps.onFileDropWarning?.(fileCount),

    onError: (error) => {
      scanningIndicator?.stop();
      scanningIndicator = null;
      showIndicator(`\u26A0 ${PRODUCT_NAME} error: ${error}`, 3000);
    },

    onCanceled: (explicitUserCancel) => {
      scanningIndicator?.stop();
      scanningIndicator = null;
      if (!explicitUserCancel) {
        showIndicator('Detection canceled', NO_PII_INDICATOR_MS);
      }
    },

    onBypassBlocked: (kind) => {
      deps.onBypassBlocked(kind);
    },

    onBypassWarned: (kind) => {
      deps.onBypassWarned(kind);
    },

    onExplicitCancelDecision: async () => deps.onExplicitCancelDecision(),

    onComposerLookup: (match) => deps.onComposerLookup(match),

    onFailClosedBlocked: () => deps.onFailClosedBlocked(),
  }, {
    waitForReady: () => deps.waitForReady(),
  });

  return { interceptor };
}
