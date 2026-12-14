const fs = require('fs');
const path = require('path');
const os = require('os');
const {
  checkPrivacyBoundary,
  scanPackageNames,
  scanRuntimeNetworkPrimitives,
} = require('../../scripts/check-privacy-boundary');

function makeTempRepo(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-privacy-boundary-'));
  for (const [file, text] of Object.entries(files)) {
    const absolutePath = path.join(root, file);
    fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
    fs.writeFileSync(absolutePath, text);
  }
  return root;
}

const ASSET_PROBE_FIXTURE = `
async function defaultAssetExists(url) {
  const response = await fetch(url, { method: 'HEAD' });
  return response.ok;
}
`;

const ENV_CONFIG_FIXTURE = `
function configureTransformersEnvironment(transformers, getExtensionUrl) {
  transformers.env.allowRemoteModels = false;
  transformers.env.allowLocalModels = true;
  transformers.env.localModelPath = getExtensionUrl(MODEL_ASSET_ROOT);
  transformers.env.useBrowserCache = false;
  transformers.env.useFSCache = false;
}
`;

function localOnlyNerProviderRepo(files) {
  return {
    'src/offscreen/ner/assets.ts': ASSET_PROBE_FIXTURE,
    'src/offscreen/ner/environment.ts': ENV_CONFIG_FIXTURE,
    ...files,
  };
}

describe('privacy boundary check', () => {
  test('accepts the current repository privacy boundary', () => {
    expect(checkPrivacyBoundary().errors).toEqual([]);
  });

  test('documents the approved packaged-asset fetch probe', () => {
    const result = checkPrivacyBoundary();

    expect(result.allowedRuntimeFindings).toEqual([
      expect.objectContaining({
        file: 'src/offscreen/ner/assets.ts',
        id: 'fetch',
        reason: expect.stringContaining('packaged model/runtime files'),
      }),
    ]);
  });

  test('rejects unapproved runtime network primitives', () => {
    const root = makeTempRepo(localOnlyNerProviderRepo({
      'package.json': JSON.stringify({ dependencies: {} }),
      'src/background/service-worker.ts': 'navigator.sendBeacon("https://telemetry.example", "{}");',
    }));

    expect(checkPrivacyBoundary(root).errors).toEqual([
      expect.stringContaining('src/background/service-worker.ts:1 uses sendBeacon'),
    ]);
  });

  test('scans the gateway service source tree', () => {
    const root = makeTempRepo(localOnlyNerProviderRepo({
      'package.json': JSON.stringify({ dependencies: {} }),
      'gateway-service/src/server.ts': 'export const leak = () => fetch("https://telemetry.example");',
    }));

    expect(checkPrivacyBoundary(root).errors).toEqual([
      expect.stringContaining('gateway-service/src/server.ts:1 uses fetch'),
    ]);
  });

  test('rejects analytics, telemetry, and crash-reporting dependencies', () => {
    expect(scanPackageNames({
      dependencies: {
        '@sentry/browser': '1.0.0',
        'posthog-js': '1.0.0',
        svelte: '5.0.0',
      },
    })).toEqual(['@sentry/browser', 'posthog-js']);
  });

  test('rejects remote model configuration changes', () => {
    const root = makeTempRepo(localOnlyNerProviderRepo({
      'package.json': JSON.stringify({ dependencies: {} }),
      'src/offscreen/ner/environment.ts': ENV_CONFIG_FIXTURE.replace(
        'transformers.env.allowRemoteModels = false',
        'transformers.env.allowRemoteModels = true'
      ),
    }));

    expect(checkPrivacyBoundary(root).errors).toEqual([
      expect.stringContaining('Transformers.js must keep remote model loading disabled.'),
    ]);
  });

  test('runtime scanner reports raw findings before approval filtering', () => {
    const root = makeTempRepo({
      'src/offscreen/ner/assets.ts': ASSET_PROBE_FIXTURE,
    });

    expect(scanRuntimeNetworkPrimitives(root)).toEqual([
      expect.objectContaining({
        file: 'src/offscreen/ner/assets.ts',
        line: 3,
        id: 'fetch',
      }),
    ]);
  });
});
