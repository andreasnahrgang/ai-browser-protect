const {
  datasetFileUrl,
  datasetUrl,
  fetchDatasetInfo,
  resolveRevision,
} = require('../../scripts/openpii-download-client');
const { parseArgs } = require('../../scripts/download-openpii-dataset');

describe('OpenPII dataset download client', () => {
  test('builds Hugging Face dataset and file URLs', () => {
    expect(datasetUrl('ai4privacy/pii-masking-openpii-1m')).toBe(
      'https://huggingface.co/datasets/ai4privacy/pii-masking-openpii-1m'
    );
    expect(datasetFileUrl('ai4privacy/pii-masking-openpii-1m', 'main', 'data/train.jsonl')).toBe(
      'https://huggingface.co/datasets/ai4privacy/pii-masking-openpii-1m/resolve/main/data/train.jsonl'
    );
    expect(datasetFileUrl('org/name', 'rev 1', 'data/my file.jsonl')).toBe(
      'https://huggingface.co/datasets/org/name/resolve/rev%201/data/my%20file.jsonl'
    );
  });

  test('resolves the dataset revision from API metadata', () => {
    expect(resolveRevision({ sha: 'abc' })).toBe('abc');
    expect(resolveRevision({ id: 'def' })).toBe('def');
    expect(resolveRevision({ siblings: [{ lfs: { oid: 'ghi' } }] })).toBe('ghi');
    expect(resolveRevision(null)).toBeUndefined();
  });

  test('fetches dataset info and returns null when the request fails', async () => {
    const okFetch = jest.fn(async () => ({ ok: true, json: async () => ({ sha: 'abc' }) }));
    await expect(fetchDatasetInfo('org/name', 'main', okFetch)).resolves.toEqual({ sha: 'abc' });

    const failingFetch = jest.fn(async () => ({ ok: false }));
    await expect(fetchDatasetInfo('org/name', 'main', failingFetch)).resolves.toBeNull();

    const throwingFetch = jest.fn(async () => {
      throw new Error('network');
    });
    await expect(fetchDatasetInfo('org/name', 'main', throwingFetch)).resolves.toBeNull();
  });

  test('parses documented download options with defaults', () => {
    expect(parseArgs([])).toEqual(
      expect.objectContaining({
        files: ['data/train.jsonl', 'data/validation.jsonl'],
        force: false,
      })
    );
    expect(parseArgs(['--file', 'data/other.jsonl', '--force'])).toEqual(
      expect.objectContaining({
        files: ['data/other.jsonl'],
        force: true,
      })
    );
    expect(() => parseArgs(['--file', '../escape.jsonl'])).toThrow(/cannot traverse/);
  });
});
