import { jest } from '@jest/globals';
import { cleanup, fireEvent, render } from '@testing-library/svelte';
import Toggle from '../../../../src/ui/shared/components/Toggle.svelte';
import Segmented from '../../../../src/ui/shared/components/Segmented.svelte';

describe('Toggle.svelte', () => {
  afterEach(cleanup);

  test('renders a switch with the given accessible label', () => {
    const { getByRole } = render(Toggle, {
      props: { checked: false, label: 'Enable detection' },
    });
    const toggle = getByRole('switch', { name: 'Enable detection' });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
  });

  test('clicking toggles the switch and reports the new state', async () => {
    const onchange = jest.fn();
    const { getByRole } = render(Toggle, {
      props: { checked: false, label: 'Toggle', onchange },
    });
    await fireEvent.click(getByRole('switch', { name: 'Toggle' }));
    expect(onchange).toHaveBeenCalledWith(true);
    expect(getByRole('switch', { name: 'Toggle' }).getAttribute('aria-checked')).toBe('true');
  });
});

describe('Segmented.svelte', () => {
  afterEach(cleanup);

  test('marks the active option and switches on click', async () => {
    const onchange = jest.fn();
    const { getByRole, getAllByRole } = render(Segmented as never, {
      props: {
        options: [
          { value: 'dark', label: 'Dark' },
          { value: 'light', label: 'Light' },
        ],
        value: 'dark',
        onchange,
        ariaLabel: 'Theme',
      } as never,
    });
    const radios = getAllByRole('radio');
    expect(radios).toHaveLength(2);
    expect(getByRole('radio', { checked: true }).textContent).toContain('Dark');
    await fireEvent.click(getByRole('radio', { name: 'Light' }));
    expect(onchange).toHaveBeenCalledWith('light');
  });
});
