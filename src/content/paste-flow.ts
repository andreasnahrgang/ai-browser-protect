import {
  PasteInterceptor,
  type CanceledPasteDecision,
  type ComposerMatch,
} from './paste-interceptor';
import type { SiteAdapter } from './site-adapters/adapter-interface';
import { ScanningIndicator } from '../ui/scanning-indicator/scanning-indicator';
import { showIndicator } from './page-indicator';
import { NO_PII_INDICATOR_MS } from '../shared/constants';
import type { PiiSpan, Settings } from '../shared/message-types';

export type PasteFlowDeps = {
  adapter: SiteAdapter;
  getSettings: () => Settings;
  onPiiDetected: (text: string, spans: PiiSpan[], timings?: { totalMs: number }) => void;
  onComposerLookup: (match: ComposerMatch) => void;
  waitForReady: () => Promise<void>;
  onBypassBlocked: (kind: 'drop' | 'ime') => void;
  onBypassWarned: (kind: 'drop' | 'ime') => void;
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

    onError: (error) => {
      scanningIndicator?.stop();
      scanningIndicator = null;
      showIndicator(`\u26A0 Privacy Guardrail error: ${error}`, 3000);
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
