import { cleanup, fireEvent, render, waitFor } from '@testing-library/svelte';
import { installChromeMock } from '../../components-support/chrome-mock';
import PopupApp from '../../../src/popup/App.svelte';

afterEach(cleanup);

describe('popup App.svelte', () => {
  test('renders the Protect tab by default and switches sections', async () => {
    installChromeMock();
    const { getByRole, findByText, getByText } = render(PopupApp as never);

    expect(getByRole('navigation', { name: 'Popup sections' })).toBeTruthy();
    expect(await findByText('Detection categories')).toBeTruthy();
    expect(getByRole('button', { name: 'Protect' }).getAttribute('aria-current')).toBe('page');

    await fireEvent.click(getByRole('button', { name: 'Detect' }));
    expect(getByText('Detection rules')).toBeTruthy();
    expect(getByRole('button', { name: 'Detect' }).getAttribute('aria-current')).toBe('page');

    await fireEvent.click(getByRole('button', { name: 'Self-test' }));
    expect(getByText('Detect self-test')).toBeTruthy();

    await fireEvent.click(getByRole('button', { name: 'Settings' }));
    expect(getByText('Clear feedback')).toBeTruthy();

    await fireEvent.click(getByRole('button', { name: 'Protect' }));
    expect(getByText('Detection categories')).toBeTruthy();
  });

  test('persists the master protection toggle', async () => {
    const chrome = installChromeMock();
    const { getByRole } = render(PopupApp as never);

    const master = getByRole('switch', { name: 'Master protection' });
    expect(master.getAttribute('aria-checked')).toBe('true');
    await fireEvent.click(master);

    await waitFor(() => {
      const saved = chrome.store.pg_settings as { enabled: boolean } | undefined;
      expect(saved?.enabled).toBe(false);
    });
  });

  test('reports a failed settings load', async () => {
    installChromeMock({ failStorageRead: true });
    const { findByRole } = render(PopupApp as never);

    const alert = await findByRole('alert');
    expect(alert.textContent).toContain('Could not load settings');
  });

  test('reports a failed settings save', async () => {
    installChromeMock({ failStorageWrite: true });
    const { getByRole, findByRole } = render(PopupApp as never);

    await fireEvent.click(getByRole('switch', { name: 'Master protection' }));

    const alert = await findByRole('alert');
    expect(alert.textContent).toContain('Could not save settings');
  });
});
