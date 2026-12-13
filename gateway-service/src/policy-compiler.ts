/**
 * Compiles a PGE gateway policy into a LiteLLM guardrail configuration.
 *
 * The PGE policy bundle stays the single source of truth; the LiteLLM YAML is
 * generated, never hand-maintained, so the two cannot drift. The emitted
 * guardrail points LiteLLM's Presidio hook at the gateway's Presidio facade.
 */

export interface GatewayPolicyInput {
  enforcementMode?: 'assistive' | 'warn' | 'block';
  minConfidence?: number;
  allowedEntities?: string[];
}

export interface LitellmCompileOptions {
  /** Base URL of the gateway Presidio facade, e.g. http://127.0.0.1:8787 */
  gatewayBaseUrl: string;
  modelName?: string;
  upstreamBaseUrl?: string;
  upstreamApiKey?: string;
  guardrailName?: string;
}

export interface CompiledLitellmConfig {
  yaml: string;
  warnings: string[];
}

/** PGE entity type → Presidio entity type. */
const PRESIDIO_ENTITY: Record<string, string> = {
  EMAIL: 'EMAIL_ADDRESS',
  PHONE: 'PHONE_NUMBER',
  CREDIT_CARD: 'CREDIT_CARD',
  IP_ADDRESS: 'IP_ADDRESS',
  SSN: 'US_SSN',
  IBAN: 'IBAN_CODE',
  PERSON: 'PERSON',
  ORGANIZATION: 'ORGANIZATION',
  LOCATION: 'LOCATION',
  DATE: 'DATE_TIME',
  ADDRESS: 'ADDRESS',
  BANK_ACCOUNT: 'BANK_ACCOUNT',
  PASSWORD: 'PASSWORD',
  USERNAME: 'USERNAME',
  URL: 'URL',
};

const DEFAULT_ENTITIES = [
  'EMAIL',
  'PHONE',
  'CREDIT_CARD',
  'IP_ADDRESS',
  'SSN',
  'IBAN',
  'PERSON',
  'ORGANIZATION',
  'LOCATION',
  'DATE',
  'ADDRESS',
];

export function compileLitellmGuardrailConfig(
  policy: GatewayPolicyInput,
  options: LitellmCompileOptions
): CompiledLitellmConfig {
  const warnings: string[] = [];
  const base = options.gatewayBaseUrl.replace(/\/?$/, '/');
  const modelName = options.modelName ?? 'mock-gpt';
  const guardrailName = options.guardrailName ?? 'pge-presidio';
  const action = policy.enforcementMode === 'block' ? 'BLOCK' : 'MASK';
  if (policy.enforcementMode === 'block') {
    warnings.push('Block-Modus blockiert alle konfigurierten Entities; die Feinpolitik bleibt im Gateway-Dienst.');
  }

  const source = policy.allowedEntities?.length ? policy.allowedEntities : DEFAULT_ENTITIES;
  const entities = new Set<string>();
  for (const entity of source) {
    const mapped = PRESIDIO_ENTITY[entity];
    if (!mapped) {
      warnings.push(`Unbekannter Entity-Typ "${entity}" wurde ausgelassen.`);
      continue;
    }
    entities.add(mapped);
  }
  if (policy.minConfidence !== undefined) {
    warnings.push(
      `minConfidence ${policy.minConfidence} wird von LiteLLM nicht abgebildet; im Gateway-Dienst erzwingen.`
    );
  }
  if (entities.size === 0) warnings.push('Keine Entities konfiguriert; der Guardrail maskiert nichts.');

  const lines = [
    'model_list:',
    `  - model_name: ${modelName}`,
    '    litellm_params:',
    `      model: openai/${modelName}`,
    `      api_base: ${options.upstreamBaseUrl ?? 'http://127.0.0.1:4010/v1'}`,
    `      api_key: ${options.upstreamApiKey ?? 'sk-mock'}`,
    'general_settings:',
    '  master_key: sk-litellm',
    'guardrails:',
    `  - guardrail_name: ${guardrailName}`,
    '    litellm_params:',
    '      guardrail: presidio',
    '      mode: pre_call',
    '      default_on: true',
    `      presidio_analyzer_api_base: ${base}`,
    `      presidio_anonymizer_api_base: ${base}`,
    '      pii_entities_config:',
    ...[...entities].sort().map((entity) => `        ${entity}: ${action}`),
  ];

  return { yaml: `${lines.join('\n')}\n`, warnings };
}
