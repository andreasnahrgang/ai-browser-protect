const fs = require('fs');
const os = require('os');
const path = require('path');

const { convertOne, expandJobs, parseArgs } = require('../../scripts/convert-onnx-to-external-data');

describe('ONNX external-data conversion script', () => {
  test('parses documented options', () => {
    expect(
      parseArgs([
        '--model',
        'bardsai-fp16',
        '--input',
        'model.onnx',
        '--output-file',
        'out.onnx',
        '--location',
        'weights.data',
        '--python',
        'python',
        '--force',
      ])
    ).toEqual({
      model: 'bardsai-fp16',
      python: 'python',
      force: true,
      help: false,
      inputFile: 'model.onnx',
      outputFile: 'out.onnx',
      location: 'weights.data',
    });
  });

  test('expands presets and validates custom output options', () => {
    expect(expandJobs({ model: 'all' })).toHaveLength(1);
    expect(expandJobs({ model: 'all' })[0]).toEqual(
      expect.objectContaining({
        modelId: 'bardsai/eu-pii-anonimization-multilang',
        inputFile: expect.stringContaining(path.join('onnx', 'model_fp16.onnx')),
      })
    );
    expect(() => expandJobs({ inputFile: 'model.onnx', location: 'weights.data' })).not.toThrow();
    expect(() => expandJobs({ model: 'missing' })).toThrow(/Unknown --model/);
  });

  test('stops before invoking Python when the input or sidecar is missing', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-external-data-'));

    try {
      expect(() => convertOne({})).toThrow('Missing --input.');
      expect(() => convertOne({ inputFile: path.join(dir, 'missing.onnx') })).toThrow(/Missing ONNX input/);

      const inputFile = path.join(dir, 'model.onnx');
      fs.writeFileSync(inputFile, Buffer.from('fake-onnx'));
      fs.writeFileSync(path.join(dir, 'model.onnx.data'), Buffer.from('existing'));

      expect(() => convertOne({ inputFile })).toThrow(/External-data output already exists/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
