import { Extraction } from './schema.js'
// Test/development injection only. Unknown inputs fail instead of pretending to be AI.
export function createFakeExtractor(fixtures) {
  const byText = new Map(fixtures.map(item => [item.maskedText, item.extraction]))
  if (byText.size !== fixtures.length) throw new Error('DUPLICATE_FIXTURE')
  return async function extract(maskedText, signal) {
    signal?.throwIfAborted()
    if (!byText.has(maskedText)) throw new Error('FAKE_FIXTURE_NOT_FOUND')
    return Extraction.parse(structuredClone(byText.get(maskedText)))
  }
}