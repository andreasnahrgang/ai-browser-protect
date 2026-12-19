const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const SRC = path.join(ROOT, 'src');
const ALLOWED = path.join('src', 'shared', 'native-messaging.ts');
const CALL = /chrome\s*\.\s*runtime\s*\??\.\s*sendNativeMessage\s*\(/;

function sourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx|js|svelte)$/.test(entry.name) ? [full] : [];
  });
}

test('only the native-messaging boundary calls chrome.runtime.sendNativeMessage', () => {
  const offenders = sourceFiles(SRC)
    .map((file) => path.relative(ROOT, file))
    .filter((file) => CALL.test(fs.readFileSync(path.join(ROOT, file), 'utf8')))
    .filter((file) => file !== ALLOWED);
  expect(offenders).toEqual([]);
});
