import { maskPhones } from './phones.js'
import { normalize } from './normalize.js'
import { getGeminiExtractor } from './extractor.js'
export function createShipmentReader({ extract = getGeminiExtractor() } = {}) {
  return async function readShipment(text, signal) {
    const { maskedText, phoneMap } = maskPhones(text)
    const raw = await extract(maskedText, signal)
    return normalize(raw, { text, maskedText, phoneMap })
  }
}