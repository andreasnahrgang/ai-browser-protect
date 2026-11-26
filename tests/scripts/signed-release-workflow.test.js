const fs = require('fs');
const path = require('path');

const workflow = fs.readFileSync(
  path.resolve(__dirname, '../../.github/workflows/ci.yml'),
  'utf8',
);

describe('signed release workflow', () => {
  test('grants the package job an OIDC token', () => {
    expect(workflow).toMatch(/package:[\s\S]*?permissions:[\s\S]*?id-token:\s*write/);
  });

  test('generates an SBOM', () => {
    expect(workflow).toContain('syft . -o cyclonedx-json=sbom.cyclonedx.json');
    expect(workflow).toContain('sbom.cyclonedx.json.sha256');
  });

  test('signs and verifies both the ZIP and the SBOM', () => {
    expect(workflow).toContain('cosign sign-blob');
    expect(workflow).toContain('cosign verify-blob');
    expect(workflow).toContain('.zip.sigstore.json');
    expect(workflow).toContain('sbom.cyclonedx.json.sigstore.json');
    expect(workflow).toContain('--certificate-identity');
    expect(workflow).toContain('https://token.actions.githubusercontent.com');
  });

  test('keeps the checksum step', () => {
    expect(workflow).toContain('sha256sum "$ARTIFACT"');
  });
});
