import { compileLitellmGuardrailConfig } from '../../gateway-service/src/policy-compiler';

describe('LiteLLM policy compiler', () => {
  test('maps block mode and the configured entities', () => {
    const { yaml, warnings } = compileLitellmGuardrailConfig(
      { enforcementMode: 'block', allowedEntities: ['EMAIL', 'PERSON'] },
      { gatewayBaseUrl: 'http://127.0.0.1:8787' }
    );

    expect(yaml).toContain('presidio_analyzer_api_base: http://127.0.0.1:8787/');
    expect(yaml).toContain('presidio_anonymizer_api_base: http://127.0.0.1:8787/');
    expect(yaml).toContain('EMAIL_ADDRESS: BLOCK');
    expect(yaml).toContain('PERSON: BLOCK');
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/Block-Modus/);
  });

  test('masks by default and warns about minConfidence', () => {
    const { yaml, warnings } = compileLitellmGuardrailConfig(
      { minConfidence: 0.7 },
      { gatewayBaseUrl: 'http://127.0.0.1:8787/' }
    );

    expect(yaml).toContain('EMAIL_ADDRESS: MASK');
    expect(yaml).toContain('IBAN_CODE: MASK');
    expect(yaml).not.toContain('BLOCK');
    expect(warnings.some((warning) => warning.includes('minConfidence 0.7'))).toBe(true);
  });

  test('drops unknown entity types with a warning', () => {
    const { yaml, warnings } = compileLitellmGuardrailConfig(
      { allowedEntities: ['EMAIL', 'NOT_A_TYPE'] },
      { gatewayBaseUrl: 'http://127.0.0.1:8787', guardrailName: 'custom' }
    );

    expect(yaml).toContain('guardrail_name: custom');
    expect(yaml).toContain('EMAIL_ADDRESS: MASK');
    expect(yaml).not.toContain('NOT_A_TYPE');
    expect(warnings.some((warning) => warning.includes('NOT_A_TYPE'))).toBe(true);
  });
});
