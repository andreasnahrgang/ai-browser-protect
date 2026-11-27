import {
  blocksOriginalPaste,
  isValidSiteKey,
  normalizeSiteEnforcement,
  requiresPasteConfirmation,
  resolveEnforcementMode,
} from '../../src/shared/enforcement';

describe('enforcement modes', () => {
  test('resolves the default and exact per-site mode', () => {
    const settings = {
      enforcementMode: 'warn',
      siteEnforcement: { 'chatgpt.com': 'block', 'claude.ai': 'assistive' },
    };
    expect(resolveEnforcementMode('https://chatgpt.com/c/1', settings)).toBe('block');
    expect(resolveEnforcementMode('https://claude.ai/chat/1', settings)).toBe('assistive');
    expect(resolveEnforcementMode('https://gemini.google.com/app', settings)).toBe('warn');
    expect(resolveEnforcementMode(undefined, settings)).toBe('warn');
    expect(resolveEnforcementMode('not a url', settings)).toBe('warn');
  });

  test('does not match subdomains or suffixes by accident', () => {
    const settings = { enforcementMode: 'assistive', siteEnforcement: { 'chatgpt.com': 'block' } };
    expect(resolveEnforcementMode('https://evil-chatgpt.com/', settings)).toBe('assistive');
    expect(resolveEnforcementMode('https://sub.chatgpt.com/', settings)).toBe('assistive');
  });

  test('normalizes valid site maps only', () => {
    expect(normalizeSiteEnforcement({
      'ChatGPT.com': 'block',
      'bad host': 'warn',
      'claude.ai': 'nope',
      'ok.example': 'warn',
    })).toEqual({ 'chatgpt.com': 'block', 'ok.example': 'warn' });
  });

  test('validates host keys', () => {
    expect(isValidSiteKey('chatgpt.com')).toBe(true);
    expect(isValidSiteKey('sub.example.co.uk')).toBe(true);
    expect(isValidSiteKey('https://chatgpt.com')).toBe(false);
    expect(isValidSiteKey('chatgpt')).toBe(false);
    expect(isValidSiteKey('.chatgpt.com')).toBe(false);
  });

  test('describes warn and block behavior', () => {
    expect(requiresPasteConfirmation('warn')).toBe(true);
    expect(requiresPasteConfirmation('assistive')).toBe(false);
    expect(blocksOriginalPaste('block')).toBe(true);
    expect(blocksOriginalPaste('warn')).toBe(false);
  });
});
