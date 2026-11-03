import type {
  NerStatus,
  SystemCompatibilityStatus,
} from '../../../src/shared/protocol/message-types';
import type { Settings } from '../../../src/shared/protocol/settings-types';

import { DEFAULT_SETTINGS } from '../../../src/shared/protocol/constants';
import { degradedStateFlags, memoryWording } from '../../../src/shared/local-ai/status';

function settings(overrides: Partial<Settings> = {}): Settings {
  return { ...DEFAULT_SETTINGS, ...overrides };
}

function status(overrides: Partial<SystemCompatibilityStatus> = {}): SystemCompatibilityStatus {
  return {
    schemaVersion: 1,
    policyVersion: 2,
    checkedAt: 0,
    webGpu: 'available',
    tier: 'ok',
    recommendation: 'none',
    notes: [],
    localAiState: 'enabled',
    runtimeState: 'ready',
    criticalModal: 'none',
    lowMemoryOverride: false,
    ...overrides,
  };
}

function ner(overrides: Partial<NerStatus> = {}): NerStatus {
  return { mode: 'transformers', state: 'ready', device: 'wasm', ...overrides };
}

describe('degradedStateFlags', () => {
  test('reports nothing when no inputs are available', () => {
    expect(degradedStateFlags(undefined, undefined, undefined)).toEqual({
      'model-failed': false,
      'low-memory-protection': false,
      'enabled-despite-low-memory': false,
      'pattern-only': false,
      'running-on-cpu': false,
      'low-memory-warning': false,
      'unknown-memory': false,
    });
  });

  test('maps the persisted local-AI states to their flags', () => {
    expect(
      degradedStateFlags(null, status({ localAiState: 'off-load-failure' }), null),
    ).toMatchObject({ 'model-failed': true });
    expect(
      degradedStateFlags(null, status({ localAiState: 'off-low-memory-auto' }), null),
    ).toMatchObject({ 'low-memory-protection': true });
    expect(
      degradedStateFlags(null, status({ localAiState: 'enabled-low-memory-override' }), null),
    ).toMatchObject({ 'enabled-despite-low-memory': true });
    expect(
      degradedStateFlags(null, status({ localAiState: 'off-user-choice' }), null),
    ).toMatchObject({ 'pattern-only': true });
  });

  test('treats an off provider as pattern-only when settings are supplied', () => {
    expect(degradedStateFlags(settings({ nerProvider: 'off' }), status(), null)).toMatchObject({
      'pattern-only': true,
    });
  });

  test('does not infer pattern-only from settings alone', () => {
    expect(
      degradedStateFlags(settings({ nerProvider: 'transformers' }), status(), null),
    ).toMatchObject({ 'pattern-only': false });
  });

  test('flags a ready WASM runtime as running on CPU', () => {
    expect(degradedStateFlags(null, status(), ner())).toMatchObject({ 'running-on-cpu': true });
  });

  test('does not flag WebGPU, loading or non-enabled states as CPU', () => {
    expect(degradedStateFlags(null, status(), ner({ device: 'webgpu' }))).toMatchObject({
      'running-on-cpu': false,
    });
    expect(degradedStateFlags(null, status(), ner({ state: 'loading' }))).toMatchObject({
      'running-on-cpu': false,
    });
    expect(
      degradedStateFlags(null, status({ localAiState: 'enabled-low-memory-override' }), ner()),
    ).toMatchObject({ 'running-on-cpu': false });
  });

  test('maps warning and unknown tiers', () => {
    expect(degradedStateFlags(null, status({ tier: 'warning' }), null)).toMatchObject({
      'low-memory-warning': true,
    });
    expect(degradedStateFlags(null, status({ tier: 'unknown' }), null)).toMatchObject({
      'unknown-memory': true,
    });
  });
});

describe('memoryWording', () => {
  test('renders the measured memory in gigabytes', () => {
    expect(memoryWording(status({ browserMemoryGb: 4 }))).toBe('4 GB');
  });

  test('falls back to "unavailable" when memory is missing', () => {
    expect(memoryWording(status())).toBe('unavailable');
    expect(memoryWording(null)).toBe('unavailable');
  });
});
