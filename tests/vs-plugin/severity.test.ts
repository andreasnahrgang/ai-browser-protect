import { resolveMode } from '../../mcp-server/src/policy';
import { diagnosticLevel, findingMessage } from '../../vs-plugin/src/severity';

describe('severity/mode mapping', () => {
  test('block is the only mode that escalates findings to errors', () => {
    expect(diagnosticLevel(resolveMode({ enforcementMode: 'block' }))).toBe('error');
    expect(diagnosticLevel(resolveMode({ enforcementMode: 'warn' }))).toBe('warning');
    expect(diagnosticLevel(resolveMode({ enforcementMode: 'assistive' }))).toBe('warning');
  });

  test('an unset or invalid mode falls back to assistive (warning)', () => {
    expect(resolveMode({})).toBe('assistive');
    expect(diagnosticLevel(resolveMode({ enforcementMode: 'nonsense' }))).toBe('warning');
    expect(diagnosticLevel(undefined)).toBe('warning');
  });

  test('diagnostic messages carry type and score only', () => {
    expect(findingMessage('EMAIL', 0.95)).toBe('PII erkannt: EMAIL (score 0.95)');
    expect(findingMessage('IBAN', 1)).toBe('PII erkannt: IBAN (score 1.00)');
  });
});
