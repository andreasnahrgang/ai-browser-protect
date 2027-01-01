const path = require('path');
const webpack = require('webpack');
const CopyPlugin = require('copy-webpack-plugin');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const sveltePreprocess = require('svelte-preprocess');
const {
  ForbidDynamicCodePlugin,
  LocalNerAssetsPlugin,
  getNerAssetCopyPatterns,
} = require('./scripts/extension-packaging');
const { loadManifest } = require('./scripts/build-manifest');
const { renderTermsHtml } = require('./scripts/terms-html');

class TermsHtmlPlugin {
  constructor(options = {}) {
    this.rootDir = options.rootDir || __dirname;
  }

  apply(compiler) {
    compiler.hooks.thisCompilation.tap('TermsHtmlPlugin', (compilation) => {
      compilation.hooks.processAssets.tap(
        {
          name: 'TermsHtmlPlugin',
          stage: compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_ADDITIONS,
        },
        () => {
          const sourcePath = path.join(this.rootDir, 'TERMS.md');
          const markdown = compiler.inputFileSystem.readFileSync(sourcePath, 'utf8');
          const html = renderTermsHtml(markdown);
          compilation.emitAsset('TERMS.html', new compiler.webpack.sources.RawSource(html));
          compilation.fileDependencies.add(sourcePath);
        }
      );
    });
  }
}

class ManifestPlugin {
  constructor(options = {}) {
    this.rootDir = options.rootDir || __dirname;
    this.enterprise = options.enterprise === true;
  }

  apply(compiler) {
    compiler.hooks.thisCompilation.tap('ManifestPlugin', (compilation) => {
      compilation.hooks.processAssets.tap(
        {
          name: 'ManifestPlugin',
          stage: compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_ADDITIONS,
        },
        () => {
          const manifest = loadManifest({ rootDir: this.rootDir, enterprise: this.enterprise });
          compilation.emitAsset(
            'manifest.json',
            new compiler.webpack.sources.RawSource(`${JSON.stringify(manifest, null, 2)}\n`)
          );
          compilation.fileDependencies.add(path.join(this.rootDir, 'manifest.json'));
          if (this.enterprise) {
            compilation.fileDependencies.add(path.join(this.rootDir, 'manifest.enterprise.json'));
          }
        }
      );
    });
  }
}

module.exports = (_env = {}) => {
  const requirePreparedModel =
    process.env.NER_MODEL_ASSETS_REQUIRED === '1' || _env.requireNerModelAssets === true;
  const enterprise = _env.enterprise === true || _env.enterprise === 'true';
  const productName = enterprise ? 'ai browser protect' : 'Privacy Guardrail';

  return {
    entry: {
      'background/service-worker': './src/background/service-worker.ts',
      'content/content-script': './src/content/content-script.ts',
      'content/clipboard-interceptor-page': './src/content/clipboard-interceptor-page.ts',
      'offscreen/offscreen': './src/offscreen/offscreen.ts',
      'system-check/system-check-offscreen': './src/system-check/system-check-offscreen.ts',
      'popup/popup': './src/popup/popup.ts',
      'options/options': './src/options/options.ts',
    },

    output: {
      path: path.resolve(__dirname, 'dist'),
      filename: '[name].js',
      clean: true,
    },

    resolve: {
      extensions: ['.svelte', '.ts', '.js', '.wasm'],
      conditionNames: ['svelte', 'browser', 'import', 'module', 'default'],
      mainFields: ['svelte', 'browser', 'module', 'main'],
    },

    module: {
      rules: [
        {
          // Transformers.js / ONNX Runtime Web / wasm-bindgen reference their
          // .wasm (and pthread worker) files via `new URL(..., import.meta.url)`.
          // Webpack would emit each referenced file as a hashed asset at the
          // dist root (~56 MB of duplicates). The runtime never uses those:
          // ner/environment.ts pins ORT to vendor/onnxruntime-web/* via wasmPaths,
          // and wasm-bridge.ts passes an explicit chrome.runtime.getURL for the
          // crate wasm. Disable URL parsing for these packages so the copies in
          // vendor/ and wasm/ (staged by CopyPlugin) stay the single source.
          test: /\.m?js$/,
          include: [
            path.resolve(__dirname, 'node_modules/@huggingface/transformers'),
            path.resolve(__dirname, 'node_modules/onnxruntime-web'),
            path.resolve(__dirname, 'crate/pkg'),
          ],
          parser: { url: false },
        },
        {
          test: /\.m?js$/,
          include: [
            path.resolve(__dirname, 'node_modules/@huggingface/transformers/dist'),
            path.resolve(__dirname, 'node_modules/onnxruntime-web/dist'),
          ],
          enforce: 'pre',
          use: [
            { loader: path.resolve(__dirname, 'scripts/strip-embind-loader.js') },
            { loader: path.resolve(__dirname, 'scripts/strip-external-code-loader.js') },
          ],
        },
        {
          test: /\.svelte$/,
          use: {
            loader: 'svelte-loader',
            options: {
              emitCss: true,
              compilerOptions: { runes: true },
              preprocess: sveltePreprocess({ typescript: true }),
            },
          },
        },
        {
          test: /\.ts$/,
          use: 'ts-loader',
          exclude: /node_modules/,
        },
        {
          test: /\.css$/,
          oneOf: [
            {
              // Overlay stylesheet is injected as a raw string into the
              // closed Shadow Root attached by the review overlay.
              include: path.resolve(__dirname, 'src/ui/overlay/overlay-styles.css'),
              use: [
                {
                  loader: 'css-loader',
                  options: { url: false, exportType: 'string' },
                },
              ],
            },
            {
              use: [MiniCssExtractPlugin.loader, { loader: 'css-loader', options: { url: false } }],
            },
          ],
        },
      ],
    },

    plugins: [
      new webpack.DefinePlugin({
        __ENTERPRISE__: JSON.stringify(enterprise),
      }),

      new MiniCssExtractPlugin({
        filename: '[name].css',
      }),

      new LocalNerAssetsPlugin({
        rootDir: __dirname,
        requirePreparedModel,
      }),

      new ForbidDynamicCodePlugin(),

      new TermsHtmlPlugin({ rootDir: __dirname }),

      new ManifestPlugin({ rootDir: __dirname, enterprise }),

      // Copy static files to dist/
      new CopyPlugin({
        patterns: [
          // manifest.json is emitted by ManifestPlugin so that the public and
          // enterprise builds share one source of truth.
          { from: 'LICENSE', to: '.' },
          { from: 'NOTICE', to: '.' },
          { from: 'TERMS.md', to: '.' },
          { from: 'THIRD_PARTY_NOTICES.md', to: '.' },
          { from: 'docs/assets/logo-privacy-guardrail-black.png', to: 'legal/logo-privacy-guardrail-black.png' },
          { from: 'src/assets', to: 'assets', globOptions: { ignore: ['**/.DS_Store'] } },
          { from: 'src/assets/fonts', to: 'fonts' },
          // Copy the generated wasm-bindgen binary asset for runtime loading.
          {
            from: 'crate/pkg/privacy_guardrail_wasm_bg.wasm',
            to: 'wasm/[name][ext]',
            noErrorOnMissing: true,
          },
          // The JS glue is loaded at runtime (webpackIgnore), so it must ship too.
          {
            from: 'crate/pkg/privacy_guardrail_wasm.js',
            to: 'wasm/[name][ext]',
            noErrorOnMissing: true,
          },
          ...(enterprise ? [{ from: 'schemas', to: 'schemas' }] : []),
          ...getNerAssetCopyPatterns(__dirname),
        ],
      }),

      // Popup HTML
      new HtmlWebpackPlugin({
        template: 'src/popup/popup.html',
        filename: 'popup/popup.html',
        chunks: ['popup/popup'],
        title: productName,
      }),

      // Options page HTML
      new HtmlWebpackPlugin({
        template: 'src/options/options.html',
        filename: 'options/options.html',
        chunks: ['options/options'],
        title: productName,
      }),

      // Offscreen HTML
      new HtmlWebpackPlugin({
        template: 'src/offscreen/offscreen.html',
        filename: 'offscreen/offscreen.html',
        chunks: ['offscreen/offscreen'],
        title: productName,
      }),

      // Lightweight passive system-check offscreen HTML
      new HtmlWebpackPlugin({
        template: 'src/system-check/system-check-offscreen.html',
        filename: 'system-check/system-check-offscreen.html',
        chunks: ['system-check/system-check-offscreen'],
      }),
    ],

    // Chrome extensions require specific settings
    optimization: {
      splitChunks: false, // Don't split — each entry must be self-contained
    },

    devtool: 'cheap-module-source-map',

    experiments: {
      asyncWebAssembly: true,
    },
  };
};
