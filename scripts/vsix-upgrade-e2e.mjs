/**
 * VS Code upgrade check: install the VSIX, then reinstall it over the existing
 * installation and confirm the extension is still listed. This is the N→N
 * path; N→N+1/N→N−1 needs two packaged versions.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const vsix = path.join(root, 'vs-plugin', 'privacy-guardrail-vs-0.1.0.vsix');
const extensionId = 'privacy-guardrail-dev.privacy-guardrail-vs';

if (!existsSync(vsix)) {
  console.log('vsix upgrade e2e: skipped (run npm run package:vs first)');
  process.exit(0);
}

const install = () =>
  execFileSync('code', ['--install-extension', vsix, '--force'], { encoding: 'utf8' });
const list = () => execFileSync('code', ['--list-extensions'], { encoding: 'utf8' });

install();
const afterInstall = list();
install();
const afterUpgrade = list();

if (!afterInstall.includes(extensionId) || !afterUpgrade.includes(extensionId)) {
  console.error(`vsix upgrade e2e: ${extensionId} missing after install/upgrade`);
  process.exit(1);
}
console.log('vsix upgrade e2e: ok (install + reinstall over existing)');
