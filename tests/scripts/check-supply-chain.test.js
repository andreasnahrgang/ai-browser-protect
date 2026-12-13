const { execFileSync } = require('node:child_process');
const path = require('node:path');

test('supply-chain invariants hold', () => {
  const output = execFileSync('node', [path.resolve(__dirname, '../../scripts/check-supply-chain.mjs')], {
    encoding: 'utf8',
  });
  expect(output).toContain('[supply-chain] ok');
});
