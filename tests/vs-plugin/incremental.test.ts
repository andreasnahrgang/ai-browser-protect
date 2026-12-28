import * as fs from 'node:fs';
import * as path from 'node:path';

import { detectPii } from '../../mcp-server/src/engine';
import type { DetectionOptions, PiiSpan } from '../../src/shared/message-types';
import {
  ScanState,
  scanDocumentState,
  scanFullState,
} from '../../vs-plugin/src/incremental';
import { offsetsToRange } from '../../vs-plugin/src/offsets';
import { findingMessage } from '../../vs-plugin/src/severity';

jest.setTimeout(120_000);

const WASM_BINARY = path.resolve(__dirname, '../../crate/pkg/privacy_guardrail_wasm_bg.wasm');
const describeWasm = fs.existsSync(WASM_BINARY) ? describe : describe.skip;

const OPTIONS: DetectionOptions = { ner_provider: 'off', ner_enabled: false };
const FILLER = 'Protokollnotiz: Die Lieferung wurde geprüft, freigegeben und archiviert.';
const PII_BLOCK = [
  'Kontakt: max.mustermann@example.com, Konto DE89 3704 0044 0532 0130 00,',
  'Rückruf +49 30 901820, Adresse: Musterstraße 12, 10115 Berlin. 😊',
].join('\n');

/** Same generated corpus as ADR 0015 / vs-plugin/spike/latency-spike.mjs. */
function makeSample(lines: number, piiEvery: number): string {
  const out: string[] = [];
  for (let i = 0; i < lines; i++) {
    out.push(FILLER);
    if (i % piiEvery === 0) out.push(PII_BLOCK);
  }
  return out.join('\n');
}

/** The diagnostics the extension builds from findings, without importing vscode. */
function diagnosticsOf(text: string, findings: ScanState['findings']) {
  return findings.map((finding) => ({
    range: offsetsToRange(text, finding),
    message: findingMessage(finding.type, finding.score),
  }));
}

function applyEdit(text: string, edit: (value: string) => string): string {
  const next = edit(text);
  expect(next).not.toBe(text);
  return next;
}

describeWasm('incremental scan equals full scan (real WASM)', () => {
  test('47.6 KB / 6 findings: identical diagnostics after an edit sequence', async () => {
    let text = makeSample(640, 320);
    let state: ScanState | undefined = await scanFullState(text, OPTIONS, detectPii);
    expect(state.findings.length).toBe(6);

    const edits: Array<(value: string) => string> = [
      (value) => value.replace(FILLER, 'Protokollnotiz geändert: Die Lieferung wurde geprüft.'),
      (value) =>
        value.slice(0, 20_000) +
        '\nNeue Zeile mit erika.musterfrau@example.org und +49 30 555123.\n' +
        value.slice(20_000),
      (value) =>
        value.replace('max.mustermann@example.com', 'erika.musterfrau@example.org'),
      (value) => value.replace(/Kontakt: .*?Konto/, 'Kontakt: ohne Mail, Konto'),
      (value) => value.replace('Musterstraße 12', 'Beispielweg 7'),
      (value) => value.replace('Rückruf +49 30 901820', 'Rückruf +49 30 12345678'),
      (value) => `${value}\nNachtrag: anna.mueller@example.de, IBAN DE89370400440532013000.\n`,
      (value) => value.slice(0, value.length - 80),
    ];

    for (const edit of edits) {
      text = applyEdit(text, edit);
      const full = await scanFullState(text, OPTIONS, detectPii);
      const outcome = await scanDocumentState(state, text, OPTIONS, detectPii);
      state = outcome.state;

      expect(outcome.state.findings).toEqual(full.findings);
      expect(outcome.state.spans).toEqual(full.spans);
      expect(diagnosticsOf(text, outcome.state.findings)).toEqual(
        diagnosticsOf(text, full.findings)
      );
    }
  });

  test('49.6 KB / 48 findings: identical diagnostics after an edit sequence', async () => {
    let text = makeSample(640, 40);
    let state: ScanState | undefined = await scanFullState(text, OPTIONS, detectPii);
    expect(state.findings.length).toBe(48);

    const edits: Array<(value: string) => string> = [
      (value) => value.replace(FILLER, `${FILLER} Zusatz.`),
      (value) =>
        value.replace('max.mustermann@example.com', 'erika.musterfrau@example.org'),
      (value) =>
        value.slice(0, 25_000) + '\nZwischenstand ohne PII.\n' + value.slice(25_000),
      (value) => value.replace('Rückruf +49 30 901820', 'Rückruf +49 30 98765432'),
      (value) => value.replace('Kontakt: ', 'Ansprechpartner: '),
    ];

    for (const edit of edits) {
      text = applyEdit(text, edit);
      const full = await scanFullState(text, OPTIONS, detectPii);
      const outcome = await scanDocumentState(state, text, OPTIONS, detectPii);
      state = outcome.state;

      expect(outcome.state.findings).toEqual(full.findings);
      expect(outcome.state.spans).toEqual(full.spans);
      expect(diagnosticsOf(text, outcome.state.findings)).toEqual(
        diagnosticsOf(text, full.findings)
      );
    }
  });
});

describe('incremental scan mechanics', () => {
  function fakeSpan(text: string, needle: string): PiiSpan[] {
    const found = needle === 'a@b.com' && text.indexOf(needle) < 0 ? 'c@d.org' : needle;
    const at = text.indexOf(found);
    if (at < 0) return [];
    return [
      {
        start: at,
        end: at + found.length,
        entity_type: 'EMAIL',
        score: 0.95,
        text: found,
        source: 'regex',
      },
    ];
  }

  const longDoc = (count: number, filler: string) =>
    Array.from({ length: count }, () => filler).join('\n');

  test('reuses the cached state when the text is unchanged', async () => {
    const calls: string[] = [];
    const detect = async (text: string) => {
      calls.push(text);
      return fakeSpan(text, 'a@b.com');
    };
    const text = `${longDoc(100, 'x'.repeat(70))}\na@b.com\n${longDoc(100, 'y'.repeat(70))}`;
    const first = await scanDocumentState(undefined, text, OPTIONS, detect);
    const second = await scanDocumentState(first.state, text, OPTIONS, detect);
    expect(second.incremental).toBe(true);
    expect(second.state).toBe(first.state);
    expect(calls).toHaveLength(1);
  });

  test('rescans only a window around the edit, not the whole document', async () => {
    const sizes: number[] = [];
    const detect = async (text: string) => {
      sizes.push(text.length);
      return fakeSpan(text, 'a@b.com');
    };
    const text = `${longDoc(100, 'x'.repeat(70))}\na@b.com\n${longDoc(100, 'y'.repeat(70))}`;
    const first = await scanDocumentState(undefined, text, OPTIONS, detect);
    const edited = text.replace('a@b.com', 'c@d.org');
    const second = await scanDocumentState(first.state, edited, OPTIONS, detect);
    expect(second.incremental).toBe(true);
    expect(sizes[0]).toBe(text.length);
    expect(sizes[1]).toBeLessThan(5000);
    expect(second.state.findings.map((f) => f.type)).toEqual(['EMAIL']);
  });

  test('falls back to a full scan when options change', async () => {
    const calls: string[] = [];
    const detect = async (text: string) => {
      calls.push(text);
      return fakeSpan(text, 'a@b.com');
    };
    const text = 'a@b.com';
    const first = await scanDocumentState(undefined, text, OPTIONS, detect);
    const second = await scanDocumentState(
      first.state,
      text,
      { ...OPTIONS, min_confidence: 0.9 },
      detect
    );
    expect(second.incremental).toBe(false);
    expect(calls).toHaveLength(2);
  });
});
