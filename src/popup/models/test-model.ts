import { get, writable, type Writable } from 'svelte/store';
import type {
  DetectionOptions,
  DetectPiiRequest,
  NerModelKey,
  NerStatus,
  PiiResultResponse,
  PiiSpan,
  Settings,
} from '../../shared/message-types';
import { filterByGroup } from '../../shared/category-groups';
import { applyAllowlistToText } from '../../shared/feedback';
import { minResolvedThreshold, resolveThreshold } from '../../shared/sensitivity-resolver';
import { clearFeedback as clearFeedbackLog, loadSettings } from '../../shared/storage';
import { currentDetectionConfig } from './detection-config';
import { status, type StatusPill } from './status-pill';

export type FeedbackCounts = { confirmed: number; ignored: number; pending: number };

export type TestModel = {
  testInput: Writable<string>;
  isRunning: Writable<boolean>;
  resultText: Writable<string>;
  runCount: Writable<number>;
  feedbackCounts: Writable<FeedbackCounts>;
  runMockDetection: () => Promise<void>;
  runDetection: () => Promise<void>;
  clearFeedback: () => Promise<void>;
};

type Timings = NonNullable<PiiResultResponse['payload']['timings']>;

function formatTimings(timings?: Timings): string {
  if (!timings) return '';
  if (timings.nerMs !== undefined) return ` in ${timings.totalMs}ms (NER ${timings.nerMs}ms)`;
  return ` in ${timings.totalMs}ms`;
}
function formatNoPii(timings?: Timings): string { return `No obvious PII detected${formatTimings(timings)}. Review before sending — detection can miss things.`; }
function formatResults(spans: PiiSpan[], timings?: Timings): string {
  let output = `Found ${spans.length} PII span(s)${formatTimings(timings)}:\n\n`;
  for (const span of spans) {
    output += `  "${span.text}"\n`;
    output += `    Type: ${span.entity_type}\n`;
    output += `    Score: ${(span.score * 100).toFixed(1)}%\n`;
    output += `    Position: ${span.start}-${span.end}\n`;
    output += `    Source: ${span.source}\n`;
    if (span.nerRawLabel) output += `    Raw label: ${span.nerRawLabel}\n`;
    output += `\n`;
  }
  return output;
}
function formatNerStatusLine(statusValue: NerStatus): string {
  const model = statusValue.modelLabel ? `${statusValue.modelLabel}: ` : '';
  const label = statusValue.state === 'ready' ? 'NER ready'
    : statusValue.state === 'idle' ? 'NER not loaded'
    : statusValue.state === 'loading' ? 'NER loading'
    : statusValue.state === 'failed' ? 'NER failed'
    : 'NER unavailable';
  return statusValue.message ? `${model}${label}: ${statusValue.message}` : `${model}${label}`;
}

export type TestModelKit = {
  model: TestModel;
  setFeedbackCounts: (counts: FeedbackCounts) => void;
};

export function createTestModel(deps: {
  getSettings: () => Settings | null;
  getNerModel: () => NerModelKey;
  applySettings: (settings: Settings) => void;
  refreshStats: () => Promise<void>;
  fetchNerStatus: (config?: DetectionOptions) => Promise<NerStatus | null>;
  renderNerStatus: (value: NerStatus) => void;
  nerStatus: Writable<StatusPill>;
  cpuFallback: Writable<boolean>;
}): TestModelKit {
  const testInput = writable("Hi, I'm Dana Reyes (dana@acme.io), card 4242 4242 4242 4242.");
  const isRunning = writable(false);
  const resultText = writable('');
  const runCount = writable(0);
  const feedbackCounts = writable<FeedbackCounts>({ confirmed: 0, ignored: 0, pending: 0 });

  async function runDetection(): Promise<void> {
    const text = get(testInput).trim();
    if (!text || isRunning && get(isRunning)) return;
    isRunning.set(true);
    resultText.set('Running detection pipeline...');
    deps.nerStatus.set(status('Loading...', 'muted'));
    deps.cpuFallback.set(false);
    try {
      const settings = await loadSettings();
      deps.applySettings(settings);
      const request: DetectPiiRequest = {
        type: 'DETECT_PII',
        payload: {
          text,
          requestId: `popup_${Date.now()}`,
          config: { ...currentDetectionConfig(settings, deps.getNerModel()), min_confidence: minResolvedThreshold(settings) },
        },
      };
      const response: PiiResultResponse = await chrome.runtime.sendMessage(request);
      if (response?.type !== 'PII_RESULT') {
        resultText.set('Error: Invalid response');
        return;
      }
      let spans = filterByGroup(response.payload.spans, settings.groupsEnabled);
      spans = applyAllowlistToText(text, spans, settings.allowlist);
      spans = spans.filter((span) => span.score >= resolveThreshold(settings, span.entity_type));
      const ner = await deps.fetchNerStatus(currentDetectionConfig(settings, deps.getNerModel()));
      if (ner) deps.renderNerStatus(ner);
      const nerLine = ner ? formatNerStatusLine(ner) : '';
      const body = spans.length === 0 ? formatNoPii(response.payload.timings) : formatResults(spans, response.payload.timings);
      resultText.set(nerLine ? `${nerLine}\n\n${body}` : body);
      runCount.update((count) => count + 1);
    } catch (error) {
      resultText.set(`Error: ${error}`);
    } finally {
      isRunning.set(false);
      await deps.refreshStats();
    }
  }

  const model: TestModel = {
    testInput,
    isRunning,
    resultText,
    runCount,
    feedbackCounts,
    runMockDetection: runDetection,
    runDetection,
    clearFeedback: async () => { await clearFeedbackLog(); await deps.refreshStats(); },
  };

  return { model, setFeedbackCounts: feedbackCounts.set };
}
