/**
 * NER wiring for the gateway: provider selection and the detection seam that
 * merges regex/company-rule spans with optional NER spans.
 */
import { stat } from 'node:fs/promises';
import { detectPii } from '../../mcp-server/src/engine';
import { createFixtureNerProvider } from '../../src/offscreen/ner/fixtures';
import { createTransformersNerProvider } from '../../src/offscreen/ner/transformers-provider';
import type { NerProvider } from '../../src/offscreen/ner/types';
import type { DetectionOptions, PiiSpan } from '../../src/shared/message-types';
import { applyNerEntityThresholds } from './ner-thresholds';

/** 'fixture' is a test double until the ONNX model assets are packaged. */
export type NerOption = 'fixture' | 'transformers' | NerProvider;

/** Regex/company-rule spans win over overlapping NER spans. */
function mergeSpans(regexSpans: PiiSpan[], nerSpans: PiiSpan[]): PiiSpan[] {
  const overlaps = (a: PiiSpan, b: PiiSpan): boolean => a.start < b.end && b.start < a.end;
  const extra = nerSpans.filter((span) => !regexSpans.some((regex) => overlaps(regex, span)));
  return [...regexSpans, ...extra].sort((a, b) => a.start - b.start);
}

/** Detection seam: regex/company rules plus optional NER, merged once. */
export function detectorFor(
  nerProvider: NerProvider | null
): (text: string, options?: DetectionOptions) => Promise<PiiSpan[]> {
  if (!nerProvider) return detectPii;
  return async (text, options) =>
    mergeSpans(
      await detectPii(text, options),
      applyNerEntityThresholds(await nerProvider.detect(text))
    );
}

/** NER is opt-in; 'fixture' is a test double until the ONNX assets are packaged. */
export function resolveNerProvider(option: NerOption | undefined): NerProvider | null {
  if (option && typeof option !== 'string') return option;
  const mode = option ?? process.env.PG_GATEWAY_NER;
  if (mode === 'fixture') return createFixtureNerProvider();
  if (mode === 'transformers') {
    const assetRoot = process.env.PG_GATEWAY_ASSET_ROOT ?? process.cwd();
    const base = assetRoot.endsWith('/') ? assetRoot : `${assetRoot}/`;
    return createTransformersNerProvider({
      // Extension URLs are filesystem paths in Node; no remote models.
      getExtensionUrl: (assetPath) => `${base}${assetPath}`,
      assetExists: async (assetPath) => {
        try {
          return (await stat(assetPath)).isFile();
        } catch {
          return false;
        }
      },
      detectWebGpu: async () => false,
      // The Node build of transformers.js has no "wasm" device (cpu/coreml/webgpu);
      // onnxruntime-node is used instead of the browser WASM backend.
      deviceOverride: 'cpu',
    });
  }
  return null;
}
