import { config } from '../../config.js';
import { maskPhones } from './phones.js';
import { fakeExtract, createGeminiExtractor } from './extractor.js';
import { normalize } from './normalize.js';

export function createShipmentReader({ ai = config.ai, extract, quotaGuard } = {}) {
  const run = extract ?? (ai.provider === 'fake' ? fakeExtract : createGeminiExtractor({ ...ai, quotaGuard }));
  return async (text, signal) => {
    signal?.throwIfAborted();
    const { maskedText, phoneMap } = maskPhones(text);
    const raw = await run(maskedText, signal);
    signal?.throwIfAborted();
    return normalize(raw, { maskedText, phoneMap });
  };
}
