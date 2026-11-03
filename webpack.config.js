const path = require('path');
const CopyPlugin = require('copy-webpack-plugin');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const sveltePreprocess = require('svelte-preprocess');
const {
  LocalNerAssetsPlugin,
  getNerAssetCopyPatterns,
} = require('./scripts/release/extension-packaging');
const { renderTermsHtml } = require('./scripts/release/terms-html');
const { ONNX_COMMON_ALIAS } = require('./scripts/checks/onnx-alias');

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
        },
      );
    });
  }
}

module.exports = (_env = {}) => {
  const requirePreparedModel =
    process.env.NER_MODEL_ASSETS_REQUIRED === '1' || _env.requireNerModelAssets === true;

  return {
    entry: {
      'background/service-worker': './src/background/service-worker.ts',
      'content/content-script': './src/content/content-script.ts',
      'content/clipboard-interceptor-page':
        './src/content/interception/clipboard-interceptor-page.ts',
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
      alias: {
        // Every onnxruntime-web dist build embeds its own onnxruntime-common,
        // and transformers.js imports `Tensor` from the standalone package.
        // Bundling that standalone copy ships a second env/Tensor implementation
        // beside the one ORT actually uses. ORT Web re-exports the same names,
        // so resolve the bare import to the module transformers already loads.
        // `scripts/checks/onnx-alias.js` holds the target because the validate
        // gate loads it and asserts the names this alias exists to provide.
        'onnxruntime-common$': ONNX_COMMON_ALIAS,
      },
    },

    module: {
      rules: [
        {
          // Transformers.js / ONNX Runtime Web reference their .wasm (and
          // pthread worker) files via `new URL(..., import.meta.url)`.
          // Webpack would emit each referenced file as a hashed asset at the
          // dist root (~56 MB of duplicates). The runtime never uses those:
          // ner-provider.ts pins ORT to vendor/onnxruntime-web/* via wasmPaths.
          // Disable URL parsing for these packages so the copies in vendor/
          // (staged by CopyPlugin) stay the single source.
          test: /\.m?js$/,
          include: [
            path.resolve(__dirname, 'node_modules/@huggingface/transformers'),
            path.resolve(__dirname, 'node_modules/onnxruntime-web'),
          ],
          parser: { url: false },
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
              // Shadow-DOM stylesheets are injected as raw strings: the
              // overlay assembles its stylesheets from styles/, and the
              // shared design system pulls in the same tokens through a
              // one-line shim so every widget root gets them too.
              include: [
                path.resolve(__dirname, 'src/content/ui/overlay/styles'),
                path.resolve(__dirname, 'src/content/ui/shared/shadow-tokens.css'),
              ],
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
      new MiniCssExtractPlugin({
        filename: '[name].css',
      }),

      new LocalNerAssetsPlugin({
        rootDir: __dirname,
        requirePreparedModel,
      }),

      new TermsHtmlPlugin({ rootDir: __dirname }),

      // Copy static files to dist/
      new CopyPlugin({
        patterns: [
          { from: 'manifest.json', to: '.' },
          { from: 'LICENSE', to: '.' },
          { from: 'NOTICE', to: '.' },
          { from: 'TERMS.md', to: '.' },
          { from: 'THIRD_PARTY_NOTICES.md', to: '.' },
          {
            from: 'docs/assets/logo-privacy-guardrail-black.png',
            to: 'legal/logo-privacy-guardrail-black.png',
          },
          { from: 'src/assets', to: 'assets', globOptions: { ignore: ['**/.DS_Store'] } },
          { from: 'src/assets/fonts', to: 'fonts' },
          // Copy the generated wasm-bindgen glue and binary for runtime loading.
          // wasm-bridge.ts imports the glue from wasm/ at runtime, so it must
          // ship next to the binary.
          {
            from: 'crate/pkg/privacy_guardrail_wasm.js',
            to: 'wasm/[name][ext]',
            noErrorOnMissing: true,
          },
          {
            from: 'crate/pkg/privacy_guardrail_wasm_bg.wasm',
            to: 'wasm/[name][ext]',
            noErrorOnMissing: true,
          },
          ...getNerAssetCopyPatterns(__dirname),
        ],
      }),

      // Popup HTML
      new HtmlWebpackPlugin({
        template: 'src/popup/popup.html',
        filename: 'popup/popup.html',
        chunks: ['popup/popup'],
      }),

      // Options page HTML
      new HtmlWebpackPlugin({
        template: 'src/options/options.html',
        filename: 'options/options.html',
        chunks: ['options/options'],
      }),

      // Offscreen HTML
      new HtmlWebpackPlugin({
        template: 'src/offscreen/offscreen.html',
        filename: 'offscreen/offscreen.html',
        chunks: ['offscreen/offscreen'],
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
