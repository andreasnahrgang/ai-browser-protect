const { execFileSync } = require('node:child_process');
const path = require('node:path');

test('compatibility manifest and generated matrix are consistent', () => {
  const script = path.resolve(__dirname, '../../scripts/check-compatibility.mjs');
  const output = execFileSync(process.execPath, [script], { encoding: 'utf8' });
  expect(output).toContain('manifest and generated matrix are consistent');
});
