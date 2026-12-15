import {
  actionForTier,
  classifyCapabilities,
  defaultRiskTier,
  type AiSitePageProbe,
} from '../../../src/shared/ai-site-shield/fingerprint';

function probe(overrides: Partial<AiSitePageProbe> = {}): AiSitePageProbe {
  return {
    hasPromptInput: false,
    hasFileInput: false,
    hasGenerateAction: false,
    embedsChatWidget: false,
    listsTools: false,
    ...overrides,
  };
}

describe('ai site fingerprint', () => {
  test('read-only directory stays readable', () => {
    const capabilities = classifyCapabilities(probe({ listsTools: true }));

    expect(capabilities).toEqual(['directory-readonly']);
    expect(defaultRiskTier(capabilities)).toBe(2);
    expect(actionForTier(2)).toBe('warn');
  });

  test('chat surfaces escalate to wrapper', () => {
    const capabilities = classifyCapabilities(
      probe({ hasPromptInput: true, embedsChatWidget: true, listsTools: true }),
    );

    expect(capabilities).toEqual(['aggregator', 'chat', 'directory-readonly', 'wrapper']);
    expect(defaultRiskTier(capabilities)).toBe(1);
    expect(actionForTier(1)).toBe('block');
  });

  test('upload and generation are tier 0', () => {
    expect(defaultRiskTier(classifyCapabilities(probe({ hasFileInput: true })))).toBe(0);
    expect(defaultRiskTier(classifyCapabilities(probe({ hasGenerateAction: true })))).toBe(0);
    expect(actionForTier(0)).toBe('block');
  });

  test('an empty probe yields no capabilities and the lowest risk', () => {
    const capabilities = classifyCapabilities(probe());

    expect(capabilities).toEqual([]);
    expect(defaultRiskTier(capabilities)).toBe(2);
  });
});
