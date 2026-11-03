import { formatShortDate } from '../../src/options/format-date';

/**
 * The options tables stamp allowlist entries, blocklist entries and vault
 * records with a short date, and the component suite cannot instrument this
 * module, so the main suite owns it. Wording is the platform locale's, so
 * these pin the contract the tables rely on instead of a rendered string.
 */
const morning = Date.UTC(2026, 10, 2, 8, 15);
const evening = Date.UTC(2026, 10, 2, 22, 40);
const nextMorning = Date.UTC(2026, 10, 3, 8, 15);

describe('formatShortDate', () => {
  test('shows the year and no time of day', () => {
    const { year } = Object.fromEntries(
      new Intl.DateTimeFormat(undefined, { year: 'numeric' })
        .formatToParts(new Date(morning))
        .map((part) => [part.type, part.value]),
    );

    // Digit shapes follow the platform locale, so the expected year comes from
    // Intl instead of a hardcoded "2026". The two tests below pin the day
    // resolution that a month/year-only format would also satisfy here.
    expect(formatShortDate(morning)).toContain(year);
    expect(formatShortDate(morning)).not.toContain(':');
  });

  test('is the same stamp for every hour of one day', () => {
    expect(formatShortDate(evening)).toBe(formatShortDate(morning));
  });

  test('separates consecutive days', () => {
    expect(formatShortDate(nextMorning)).not.toBe(formatShortDate(morning));
  });
});
