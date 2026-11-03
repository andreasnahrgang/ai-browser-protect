import { cleanup, render } from '@testing-library/svelte';
import AppHeader from '../../../../src/ui/shared/components/AppHeader.svelte';
import CardHeading from '../../../../src/ui/shared/components/CardHeading.svelte';
import DFKILogo from '../../../../src/ui/shared/components/DFKILogo.svelte';
import LoadErrorAlert from '../../../../src/ui/shared/components/LoadErrorAlert.svelte';
import PGLogo from '../../../../src/ui/shared/components/PGLogo.svelte';

afterEach(cleanup);

describe('CardHeading.svelte', () => {
  test('renders the hint when there is no badge', () => {
    const { getByText } = render(CardHeading, {
      props: { title: 'Detection rules', hint: 'per-category' },
    });
    expect(getByText('Detection rules')).toBeTruthy();
    expect(getByText('per-category')).toBeTruthy();
  });

  test('prefers the badge over the hint', () => {
    const { getByText, queryByText } = render(CardHeading, {
      props: { title: 'Entities', badge: '2 of 3', hint: 'per-category' },
    });
    expect(getByText('2 of 3')).toBeTruthy();
    expect(queryByText('per-category')).toBeNull();
  });
});

describe('brand logos', () => {
  test('DFKILogo keeps its accessible name at the requested height', () => {
    const { getByRole } = render(DFKILogo, { props: { height: 32 } });
    const logo = getByRole('img', { name: 'DFKI' });
    expect(logo.getAttribute('height')).toBe('32');
  });

  test('PGLogo exposes its size and derives gradient ids from the provided prefix', () => {
    const { getByRole, container } = render(PGLogo, {
      props: { size: 24, gradId: 'popup-logo' },
    });
    const logo = getByRole('img', { name: 'Privacy Guardrail' });
    expect(logo.getAttribute('width')).toBe('24');
    expect(container.querySelector('#popup-logo-shield')).toBeTruthy();
    expect(container.querySelector('#popup-logo-rays')).toBeTruthy();
  });
});

describe('AppHeader.svelte', () => {
  test('renders the shared brand row with its subtitle and DFKI link', () => {
    const { getByText, getByRole } = render(AppHeader, {
      props: { subtitle: 'Extension Settings' },
    });

    expect(getByText('Privacy Guardrail')).toBeTruthy();
    expect(getByText('BETA')).toBeTruthy();
    expect(getByText('Extension Settings')).toBeTruthy();
    expect(getByRole('link', { name: 'by DFKI' })).toBeTruthy();
  });

  test('shows the "by" prefix only when asked', () => {
    const plain = render(AppHeader, { props: { subtitle: 'v0.5.0 · model' } });
    expect(plain.queryByText('by')).toBeNull();
    cleanup();

    const withByline = render(AppHeader, { props: { subtitle: 'Settings', byline: true } });
    expect(withByline.getByText('by')).toBeTruthy();
  });
});

describe('LoadErrorAlert.svelte', () => {
  test('renders nothing without an error', () => {
    const { queryByRole } = render(LoadErrorAlert, {
      props: { loadError: null, saveError: null },
    });

    expect(queryByRole('alert')).toBeNull();
  });

  test('renders one alert per reported error', () => {
    const { getAllByRole } = render(LoadErrorAlert, {
      props: { loadError: 'storage locked', saveError: 'quota exceeded' },
    });

    const alerts = getAllByRole('alert');
    expect(alerts).toHaveLength(2);
    expect(alerts[0].textContent).toContain('Could not load settings: storage locked');
    expect(alerts[1].textContent).toContain('Could not save settings: quota exceeded');
  });
});
