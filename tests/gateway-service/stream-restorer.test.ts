import { PlaceholderStreamRestorer } from '../../gateway-service/src/stream-restorer';

const mapping = new Map([
  ['[EMAIL_1]', 'max@example.com'],
  ['[PERSON_2]', 'Anna Müller'],
]);

function restoreOneShot(text: string): string {
  const restorer = new PlaceholderStreamRestorer(mapping);
  return restorer.push(text) + restorer.flush();
}

describe('PlaceholderStreamRestorer', () => {
  test('restores placeholders in one chunk', () => {
    expect(restoreOneShot('Kontakt: [EMAIL_1], [PERSON_2].')).toBe(
      'Kontakt: max@example.com, Anna Müller.',
    );
  });

  test('produces the same output for every single-character split', () => {
    const text = 'Kontakt: [EMAIL_1], [PERSON_2]. Ende';
    const oneShot = restoreOneShot(text);
    for (let split = 0; split <= text.length; split++) {
      const restorer = new PlaceholderStreamRestorer(mapping);
      const first = restorer.push(text.slice(0, split));
      const second = restorer.push(text.slice(split));
      expect({ split, text: first + second + restorer.flush() }).toEqual({ split, text: oneShot });
    }
  });

  test('holds back a partial placeholder across chunks', () => {
    const restorer = new PlaceholderStreamRestorer(mapping);
    expect(restorer.push('mail: [EMA')).toBe('mail: ');
    expect(restorer.push('IL_1] ok')).toBe('max@example.com ok');
    expect(restorer.flush()).toBe('');
  });

  test('leaves unknown placeholders untouched', () => {
    expect(restoreOneShot('[UNKNOWN_9]')).toBe('[UNKNOWN_9]');
  });

  test('flush emits an incomplete trailing fragment', () => {
    const restorer = new PlaceholderStreamRestorer(mapping);
    expect(restorer.push('tail [EMAIL')).toBe('tail ');
    expect(restorer.flush()).toBe('[EMAIL');
  });

  test('does not hold ordinary brackets', () => {
    const restorer = new PlaceholderStreamRestorer(mapping);
    expect(restorer.push('a [ b')).toBe('a [ b');
    expect(restorer.flush()).toBe('');
  });
});
