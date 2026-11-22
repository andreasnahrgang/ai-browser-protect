import { jest } from '@jest/globals';
import { cleanup, fireEvent, render } from '@testing-library/svelte';
import { writable } from 'svelte/store';
import CompanySecretsCard from '../../../src/options/components/CompanySecretsCard.svelte';
import type { CompanySecretsStatus } from '../../../src/shared/company-secrets/status';
import type { CompanySecretsRuleSummary } from '../../../src/shared/protocol/company-secrets';

afterEach(cleanup);

function status(overrides: Partial<CompanySecretsStatus> = {}): CompanySecretsStatus {
  return {
    hostState: 'reachable',
    source: 'native',
    packId: 'tenant-pack',
    packVersion: '1.2.0',
    signatureState: 'verified',
    activeRuleCount: 2,
    rejectedRules: [],
    lastSyncAt: 1_700_000_000_000,
    lastError: null,
    lastErrorCode: null,
    cacheAgeHours: null,
    ...overrides,
  };
}

const RULES: CompanySecretsRuleSummary[] = [
  { id: 'project', pattern: 'PRJ-[A-Z]{3}', entityType: 'PROJECT_CODE', priority: 10 },
  { id: 'ticket', pattern: 'TICKET-\\d+', entityType: 'TICKET_ID', priority: 20 },
];

function renderCard(
  overrides: {
    status?: CompanySecretsStatus | null;
    rules?: CompanySecretsRuleSummary[];
    error?: string | null;
    refresh?: () => Promise<void>;
  } = {},
) {
  return render(CompanySecretsCard, {
    props: {
      status: writable(overrides.status === undefined ? status() : overrides.status),
      rules: writable(overrides.rules ?? RULES),
      error: writable(overrides.error ?? null),
      refresh: overrides.refresh ?? (async () => undefined),
    },
  });
}

describe('CompanySecretsCard.svelte', () => {
  test('shows pack identity, signature state, counts, and active rules', () => {
    const screen = renderCard();
    const text = screen
      .getByRole('heading', { name: 'Company Secrets' })
      .closest('section')?.textContent;

    expect(text).toContain('tenant-pack · v1.2.0');
    expect(text).toContain('verified');
    expect(text).toContain('Active rules (2)');
    expect(text).toContain('PRJ-[A-Z]{3}');
    expect(text).toContain('TICKET-\\d+');
  });

  test('lists runtime rejections with their reasons', () => {
    const screen = renderCard({
      status: status({
        rejectedRules: [{ index: 1, pattern: '(', reason: 'invalid regex' }],
      }),
    });

    const text = screen.getByText('Rejected by the Rust pipeline').closest('div')?.textContent;
    expect(text).toContain('#1');
    expect(text).toContain('invalid regex');
  });

  test('shows the structured last error and cache age', () => {
    const screen = renderCard({
      status: status({
        source: 'cache',
        signatureState: 'invalid',
        lastError: 'PACK_SIGNATURE_INVALID: mismatch',
        lastErrorCode: 'PACK_SIGNATURE_INVALID',
        cacheAgeHours: 4.6,
      }),
    });

    expect(screen.getByText(/PACK_SIGNATURE_INVALID: mismatch/)).toBeTruthy();
    expect(screen.getByText('4h')).toBeTruthy();
  });

  test.each([
    {
      name: 'host missing',
      overrides: { hostState: 'not-installed', source: 'none', activeRuleCount: 0 } as const,
      text: 'not-installed',
    },
    {
      name: 'signature invalid',
      overrides: {
        signatureState: 'invalid',
        lastError: 'PACK_SIGNATURE_INVALID: mismatch',
        lastErrorCode: 'PACK_SIGNATURE_INVALID',
      } as const,
      text: '[PACK_SIGNATURE_INVALID] PACK_SIGNATURE_INVALID: mismatch',
    },
    {
      name: 'pack invalid',
      overrides: {
        signatureState: 'invalid',
        lastError: 'PACK_UNSUPPORTED: schema 3',
        lastErrorCode: 'PACK_UNSUPPORTED',
      } as const,
      text: '[PACK_UNSUPPORTED] PACK_UNSUPPORTED: schema 3',
    },
  ])('renders the $name state from the status contract', ({ overrides, text }) => {
    const screen = renderCard({ status: status(overrides) });
    expect(
      screen.getByRole('heading', { name: 'Company Secrets' }).closest('section')?.textContent,
    ).toContain(text);
  });

  test('reports a background read failure', () => {
    const screen = renderCard({ error: 'Could not reach the extension service.' });
    expect(screen.getByRole('note').textContent).toContain('Could not reach the extension');
  });

  test('renders an unconfigured state without inventing facts', () => {
    const screen = renderCard({ status: null, rules: [] });

    expect(screen.getByText(/No local sync has completed/)).toBeTruthy();
    expect(screen.getByText('Active rules (0)')).toBeTruthy();
  });

  test('tests a sample locally and never refreshes or persists it', async () => {
    const refresh = jest.fn(async () => undefined);
    const screen = renderCard({ refresh });

    await fireEvent.input(screen.getByLabelText('Test a sample locally'), {
      target: { value: 'PRJ-ABC and nope' },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Test locally' }));

    expect(screen.getByRole('status').textContent).toContain('1 of 2 rule(s) matched');
    expect(screen.getByRole('status').textContent).toContain('Rust remains authoritative');
    expect(screen.getAllByText('project').length).toBeGreaterThan(0);
    expect(refresh).not.toHaveBeenCalled();
  });

  test('asks for a sample instead of reporting zero matches', async () => {
    const screen = renderCard();

    await fireEvent.click(screen.getByRole('button', { name: 'Test locally' }));

    expect(screen.getByRole('status').textContent).toContain('Enter a sample');
  });
});
