import { createQuotaGuard } from './quota.js'
import { GoogleGenAI } from '@google/genai'
import { z } from 'zod'
import { Extraction, EXTRACTION_INSTRUCTIONS, parts } from './schema.js'
import { geminiSettings } from './settings.js'

const inputSchema = z.string().trim().min(1).max(10_000)
export { Extraction, parts };
let extractor


/**
 * Initialize the Gemini reader once per server process. Call during backend
 * startup after environment configuration has been loaded, then reuse the
 * returned function for every draft request.
 */
export function createGeminiExtractor(options = {}) {
  const defaults = geminiSettings()
  const {
    client: suppliedClient,
    quotaGuard: suppliedGuard,
    apiKey = defaults.apiKey,
    model = defaults.model,
    instructions = EXTRACTION_INSTRUCTIONS,
    timeoutMs = defaults.timeoutMs
  } = options

  if (!apiKey || !model || !instructions) throw new Error('AI_CONFIG_REQUIRED')
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1) throw new Error('AI_CONFIG_INVALID')

  const quotaGuard = suppliedGuard ?? createQuotaGuard({ path: process.env.AI_QUOTA_STATE_PATH })
  const client = suppliedClient ?? new GoogleGenAI({
    apiKey,
    vertexai: false,
    httpOptions: { timeout: timeoutMs, retryOptions: { attempts: 1 } }
  })
  const responseJsonSchema = z.toJSONSchema(Extraction, { target: 'draft-7' })
  delete responseJsonSchema.$schema

  const extractor = async function extract(maskedText, signal) {

    signal?.throwIfAborted()
    const text = inputSchema.parse(maskedText).normalize('NFC')
    const refs = [...new Set(text.match(/\[TEL_[a-f0-9-]+\]/g) || [])]
    const phoneRef = { anyOf: [{ type: 'null' }, ...(refs.length ? [{ type: 'string', enum: refs }] : [])] }
    const requestSchema = { ...responseJsonSchema, properties: { ...responseJsonSchema.properties, phoneRef } }
    const result = await quotaGuard.run(() => {
      signal?.throwIfAborted()
      return client.models.generateContent({
        model, contents: text,
        config: { systemInstruction: instructions, responseMimeType: 'application/json', responseJsonSchema: requestSchema, abortSignal: signal }
      })
    })
    if (result.candidates?.[0]?.finishReason !== 'STOP' || !result.text?.trim()) {
      throw new Error('AI_NO_USABLE_OUTPUT')
    }

    let raw
    try {
      raw = Extraction.parse(JSON.parse(result.text))
    } catch {
      throw new Error('AI_INVALID_OUTPUT')
    }

    for (const key of parts) {
      const value = raw[key]
      if (value !== null && (!value.trim() || !text.includes(value.normalize('NFC')))) {
        throw new Error('UNSUPPORTED_FRAGMENT')
      }
    }

    if (raw.intent !== 'CREATE_ONE' && parts.some(key => raw[key] !== null)) {
      throw new Error('AI_INVALID_OUTPUT')
    }

    return raw
  }

  extractor.quotaStatus = () => quotaGuard.status()
  return extractor
}

/** Reuse the process-wide reader, initializing it lazily if startup did not. */
export function getGeminiExtractor() {
  return initializeGeminiExtractor()
}

/** Async status; expose only through an authenticated backend route. */
export function getGeminiQuotaState() {
  if (!extractor) throw new Error('AI_CONFIG_REQUIRED')
  return extractor.quotaStatus()
}
export function initializeGeminiExtractor(options) {
  if (!extractor) extractor = createGeminiExtractor(options)
  return extractor
}

export async function fakeExtract(text) {
  const raw = { intent: 'CREATE_ONE', ...Object.fromEntries(parts.map(key => [key, null])), ambiguous: [] };
  const phoneRef = text.match(/\[TEL_[a-f0-9-]+\]/)?.[0];
  if (phoneRef && text === `Gửi cho Nguyễn Văn An, ${phoneRef}, 175 Ngõ Quỳnh, Hà Nội, 2 chiếc áo, nặng 500g, thu hộ 450k.`) {
    return { ...raw, receiverName: 'Nguyễn Văn An', phoneRef, addressText: '175 Ngõ Quỳnh, Hà Nội',
      provinceText: 'Hà Nội', goodsText: '2 chiếc áo', weightText: '500g', codText: 'thu hộ 450k' };
  }
  if (text === 'Gửi An 1 áo, giá 450k, nặng 500g') return { ...raw, receiverName: 'An', goodsText: '1 áo', weightText: '500g' };
  if (text === 'Gửi An và Bình ở hai địa chỉ') return { ...raw, intent: 'MULTIPLE' };
  if (text === 'Thử quá thời gian') throw new Error('AI_TIMEOUT');
  return { ...raw, intent: 'OTHER' };
}

export function makeOpenAIExtractor({apiKey, model = 'gpt-6-luna', timeoutMs = 30000, fetchImpl = fetch}) {
  if (!apiKey) throw new Error('OPENAI_API_KEY_REQUIRED');
  const schema = z.toJSONSchema(Extraction);
  delete schema.$schema;
  return async (maskedText, signal) => {
    const deadline = AbortSignal.timeout(timeoutMs);
    const response = await fetchImpl('https://api.openai.com/v1/responses', {
      method: 'POST', signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
      headers: {'Authorization': 'Bearer ' + apiKey, 'Content-Type': 'application/json'},
      body: JSON.stringify({model, store: false, instructions: EXTRACTION_INSTRUCTIONS, input: maskedText,
        text: {format: {type: 'json_schema', name: 'shipment', strict: true, schema}}})
    });
    const body = await response.json();
    if (!response.ok) throw Object.assign(new Error('OPENAI_REQUEST_FAILED'), {
      status: response.status, retryAfter: response.headers?.get?.('retry-after'), code: body.error?.code === 'insufficient_quota' ? 'AI_CREDITS_EXHAUSTED' : 'AI_PROVIDER_ERROR'
    });
    const text = (body.output || []).filter(x=>x.type==='message').flatMap(x=>x.content || []).filter(x=>x.type==='output_text').map(x=>x.text).join('');
    if (body.status !== 'completed' || !text.trim()) throw new Error('AI_NO_USABLE_OUTPUT');
    try { return Extraction.parse(JSON.parse(text)); } catch { throw new Error('AI_INVALID_OUTPUT'); }
  };
}
