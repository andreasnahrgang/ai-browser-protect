import * as path from 'path';
import {
  DEFAULT_NER_MODEL,
  NER_DTYPE_FILE_SUFFIX,
  NER_MODELS,
  type NerDtype,
  nerModelDefinitionFor,
} from '../src/shared/constants';
import type { NerModelKey } from '../src/shared/message-types';
import { dtypeForDevice } from '../src/offscreen/ner-provider';

export interface BenchmarkCliOptions {
  corpusPath: string;
  model: NerModelKey;
  dtype?: NerDtype;
  regexOnly: boolean;
  outputPath?: string;
  rootDir: string;
  help: boolean;
}

const DEFAULT_CORPUS_PATH = 'benchmarks/corpora/openpii-generated.jsonl';

export function benchmarkCliUsage(): string {
  return `
Run the OpenPII benchmark detection harness.

Usage:
  node scripts/run-openpii-benchmark.js [--corpus <path>] [--model <key> | --regex-only] [--out <path>]

Options:
  --corpus <path>     Benchmark JSONL corpus. Default: ${DEFAULT_CORPUS_PATH}
  --model <key>       Transformer model to run: ${NER_MODELS.map((model) => model.key).join(', ')}. Default: ${DEFAULT_NER_MODEL}
  --dtype <dtype>     ONNX artifact to load: ${Object.keys(NER_DTYPE_FILE_SUFFIX).join(', ')}. Default: the model's CPU-path artifact (${defaultBenchmarkDtype()} for ${DEFAULT_NER_MODEL}).
  --regex-only        Disable NER and run the final WASM regex/merge path only.
  --out <path>        Optional JSON output path for the raw detection run.
  --help              Show this help.
`.trim();
}

export function parseBenchmarkCliArgs(
  argv: string[],
  rootDir = process.cwd()
): BenchmarkCliOptions {
  const options: BenchmarkCliOptions = {
    corpusPath: path.resolve(rootDir, DEFAULT_CORPUS_PATH),
    model: DEFAULT_NER_MODEL,
    regexOnly: false,
    rootDir,
    help: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = (): string => {
      const value = argv[index + 1];
      if (!value || value.startsWith('--')) throw new Error(`${arg} requires a value.`);
      index += 1;
      return value;
    };

    switch (arg) {
      case '--corpus':
        options.corpusPath = path.resolve(rootDir, next());
        break;
      case '--model':
        options.model = parseModelKey(next());
        break;
      case '--dtype':
        options.dtype = parseDtype(next());
        break;
      case '--regex-only':
        options.regexOnly = true;
        break;
      case '--out':
        options.outputPath = path.resolve(rootDir, next());
        break;
      case '--help':
      case '-h':
        options.help = true;
        break;
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }

  return options;
}

function parseModelKey(value: string): NerModelKey {
  const model = NER_MODELS.find((candidate) => candidate.key === value);
  if (!model) {
    throw new Error(`Unknown model "${value}". Supported models: ${NER_MODELS.map((item) => item.key).join(', ')}.`);
  }
  return model.key;
}

function parseDtype(value: string): NerDtype {
  const dtypes = Object.keys(NER_DTYPE_FILE_SUFFIX) as NerDtype[];
  const dtype = dtypes.find((candidate) => candidate === value);
  if (!dtype) {
    throw new Error(`Unknown dtype "${value}". Supported dtypes: ${dtypes.join(', ')}.`);
  }
  return dtype;
}

export function defaultBenchmarkDtype(modelKey: NerModelKey = DEFAULT_NER_MODEL): NerDtype {
  return dtypeForDevice(nerModelDefinitionFor(modelKey), 'cpu');
}
