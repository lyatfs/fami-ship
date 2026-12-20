import { config } from '../../config.js';
import { maskPhones } from './phones.js';
import { Extraction, parts, fakeExtract, makeExtractor } from './extractor.js';
import { normalize } from './normalize.js';

export function createShipmentReader({ ai = config.ai, extract = ai.provider === 'fake' ? fakeExtract : makeExtractor(ai) } = {}) {
  return async (text, signal) => {
    signal?.throwIfAborted();
    const { maskedText, phoneMap } = maskPhones(text);
    const result = Extraction.safeParse(await extract(maskedText, signal));
    if (!result.success) throw new Error('AI_INVALID_OUTPUT');
    const raw = result.data;
    for (const key of parts) {
      const value = raw[key];
      if (key === 'phoneRef' && value !== null && !phoneMap.has(value)) throw new Error('INVALID_PHONE_REF');
      if (value !== null && (!value.trim() || !maskedText.includes(value) || (key !== 'phoneRef' && value.includes('[TEL_')))) {
        throw new Error('UNSUPPORTED_FRAGMENT');
      }
      if (raw.ambiguous.includes(key)) raw[key] = null;
    }
    return normalize(raw, { text, maskedText, phoneMap });
  };
}
