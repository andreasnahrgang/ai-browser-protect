import * as os from 'node:os';
import * as path from 'node:path';

import { configureTransformersEnvironment } from '../../src/offscreen/ner/environment';
import { createTransformersNerProvider } from '../../src/offscreen/ner/transformers-provider';
import type { TransformersModule } from '../../src/offscreen/ner/types';
import { startGateway } from '../../gateway-service/src/server';

describe('node NER configuration', () => {
  it('configures transformers for local asset paths without remote access', () => {
    const transformers = {
      env: { backends: { onnx: { wasm: {} } } },
    } as unknown as TransformersModule;

    configureTransformersEnvironment(
      transformers,
      (assetPath) => `/assets/${assetPath}`,
      'wasm'
    );

    const env = transformers.env;
    expect(env.allowRemoteModels).toBe(false);
    expect(env.allowLocalModels).toBe(true);
    expect(env.localModelPath).toBe('/assets/models/');
    expect(env.backends.onnx.wasm!.wasmPaths).toEqual({
      mjs: '/assets/vendor/onnxruntime-web/ort-wasm-simd-threaded.mjs',
      wasm: '/assets/vendor/onnxruntime-web/ort-wasm-simd-threaded.wasm',
    });
    expect(env.backends.onnx.wasm!.numThreads).toBe(1);
  });

  it('creates a lazy transformers provider without loading a model', () => {
    const provider = createTransformersNerProvider({
      getExtensionUrl: (assetPath) => `/assets/${assetPath}`,
      detectWebGpu: async () => false,
      deviceOverride: 'wasm',
    });

    expect(provider.mode).toBe('transformers');
    expect(typeof provider.detect).toBe('function');
  });

  it('fails on missing assets before loading the model', async () => {
    let loaded = false;
    const provider = createTransformersNerProvider({
      getExtensionUrl: (assetPath) => path.join(os.tmpdir(), 'pg-missing-assets', assetPath),
      detectWebGpu: async () => false,
      deviceOverride: 'wasm',
      loadTransformers: async () => {
        loaded = true;
        throw new Error('must not load without assets');
      },
    });

    await expect(provider.detect('Anna Müller')).rejects.toThrow();
    expect(loaded).toBe(false);
  });

  it('refuses to start when requested NER cannot load', async () => {
    const previous = process.env.PG_GATEWAY_ASSET_ROOT;
    process.env.PG_GATEWAY_ASSET_ROOT = path.join(os.tmpdir(), 'pg-missing-assets');
    try {
      await expect(
        startGateway({ ner: 'transformers', warmup: true, port: 0, accessLog: false })
      ).rejects.toThrow();
    } finally {
      if (previous === undefined) delete process.env.PG_GATEWAY_ASSET_ROOT;
      else process.env.PG_GATEWAY_ASSET_ROOT = previous;
    }
  });
});
