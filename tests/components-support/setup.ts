import { TextDecoder, TextEncoder } from 'node:util';

// jsdom does not provide the encoding globals. Install Node's implementations
// before any test module (and therefore any component import chain) is
// evaluated.
Object.assign(globalThis, { TextEncoder, TextDecoder });
