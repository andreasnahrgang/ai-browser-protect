import { cleanup, render } from '@testing-library/svelte';
import { installChromeMock } from '../../components-support/chrome-mock';
import OptionsApp from '../../../src/options/App.svelte';

afterEach(cleanup);

describe('options App.svelte', () => {
  test('renders every settings section', async () => {
    installChromeMock();
    const { findByText, container } = render(OptionsApp as never);

    expect(container.textContent).toContain('Extension Settings');
    expect(await findByText('Local AI resource guard')).toBeTruthy();
    for (const id of [
      'system-compatibility-section',
      'sensitivity-section',
      'allowlist-section',
      'blocklist-section',
      'vault-section',
      'cancel-detection-section',
      'code-blocks-section',
      'support-section',
      'debug-system-check-section',
    ]) {
      expect(container.querySelector(`#${id}`)).toBeTruthy();
    }
  });

  test('reports a failed initial load', async () => {
    installChromeMock({ failStorageRead: true });
    const { findByRole } = render(OptionsApp as never);

    const alert = await findByRole('alert');
    expect(alert.textContent).toContain('Could not load settings');
  });
});
