import { config } from '../../config.js';
import { maskPhones } from './phones.js';
import { fakeExtract, createGeminiExtractor, makeOpenAIExtractor } from './extractor.js';
import { normalize } from './normalize.js';

export function createShipmentReader({ ai = config.ai, extract, quotaGuard } = {}) {
  let run = extract;
  if (!run && ai.provider === 'openai') {
    const openai = makeOpenAIExtractor({ ...ai, model: ai.openaiModel });
    run = quotaGuard ? (text, signal) => quotaGuard.run(() => openai(text, signal)) : openai;
  }
  run ??= ai.provider === 'fake' ? fakeExtract : createGeminiExtractor({ ...ai, quotaGuard });
  return async (text, signal) => {
    signal?.throwIfAborted();
    const { maskedText, phoneMap } = maskPhones(text);
    const raw = await run(maskedText, signal);
    signal?.throwIfAborted();
    return normalize(raw, { maskedText, phoneMap });
  };
}
