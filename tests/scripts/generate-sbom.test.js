const { parseArgs } = require('../../scripts/generate-sbom');

describe('generate-sbom', () => {
  test('defaults to sbom.cyclonedx.json', () => {
    expect(parseArgs([])).toBe('sbom.cyclonedx.json');
  });

  test('accepts an explicit output path', () => {
    expect(parseArgs(['--output', 'release/sbom.json'])).toBe('release/sbom.json');
  });

  test('rejects unknown options', () => {
    expect(() => parseArgs(['--wat'])).toThrow('Unknown option');
  });
});
