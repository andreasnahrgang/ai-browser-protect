/**
 * Optional NER for the MCP server.
 *
 * The WASM engine covers regex and company rules. When local model assets are
 * configured, the same Transformers.js provider as the gateway adds NER spans;
 * regex spans always win on overlap. Default is off: no model is bundled.
 */
import { stat } from 'node:fs/promises';
import { detectPii } from './engine';

import { createFixtureNerProvider } from '../../src/offscreen/ner/fixtures';
import type { NerProvider } from '../../src/offscreen/ner/types';
import type { DetectionOptions, PiiSpan } from '../../src/shared/message-types';

/** Regex/company-rule spans win over overlapping NER spans. */
export function mergeSpans(regexSpans: PiiSpan[], nerSpans: PiiSpan[]): PiiSpan[] {
  const overlaps = (a: PiiSpan, b: PiiSpan): boolean => a.start < b.end && b.start < a.end;
  const extra = nerSpans.filter((span) => !regexSpans.some((regex) => overlaps(regex, span)));
  return [...regexSpans, ...extra].sort((a, b) => a.start - b.start);
}

let cachedProvider: NerProvider | null | undefined;

function assetBase(): string {
  const root = process.env.PG_MCP_ASSET_ROOT ?? process.cwd();
  return root.endsWith('/') ? root : `${root}/`;
}

function nerProvider(): NerProvider | null {
  if (cachedProvider !== undefined) return cachedProvider;
  const mode = process.env.PG_MCP_NER;
  if (mode === 'fixture') {
    cachedProvider = createFixtureNerProvider();
  } else if (mode === 'transformers') {
    // Lazy require keeps extension-only NER modules out of the MCP build.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { createTransformersNerProvider } = require('../../src/offscreen/ner/transformers-provider') as {
      createTransformersNerProvider: (options: {
        getExtensionUrl: (assetPath: string) => string;
        assetExists: (assetPath: string) => Promise<boolean>;
        detectWebGpu: () => Promise<boolean>;
        deviceOverride: 'cpu';
      }) => NerProvider;
    };
    cachedProvider = createTransformersNerProvider({
      getExtensionUrl: (assetPath) => `${assetBase()}${assetPath}`,
      assetExists: async (assetPath) => {
        try {
          return (await stat(assetPath)).isFile();
        } catch {
          return false;
        }
      },
      detectWebGpu: async () => false,
      deviceOverride: 'cpu',
    });
  } else {
    cachedProvider = null;
  }
  return cachedProvider;
}

export function resetNerProviderForTests(): void {
  cachedProvider = undefined;
}

/** Engine detection plus optional NER; identical to detectPii when NER is off. */
export async function detectWithOptionalNer(
  text: string,
  options?: DetectionOptions
): Promise<PiiSpan[]> {
  const regexSpans = await detectPii(text, options);
  const provider = nerProvider();
  if (!provider) return regexSpans;
  return mergeSpans(regexSpans, await provider.detect(text));
}
