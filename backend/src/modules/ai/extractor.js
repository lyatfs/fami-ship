import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';

export const parts = [
  'receiverName', 'phoneRef', 'addressText', 'provinceText', 'districtText',
  'goodsText', 'weightText', 'dimensionsText', 'codText', 'declaredText', 'feePayerText'
];
import { Extraction, EXTRACTION_INSTRUCTIONS } from './schema.js';
export { Extraction } from './schema.js';

const instructions = EXTRACTION_INSTRUCTIONS;

export function makeExtractor({ apiKey, model, timeoutMs }) {
  if (!apiKey) throw new Error('GEMINI_API_KEY_REQUIRED');
  const client = new GoogleGenAI({
    apiKey, vertexai: false, httpOptions: { timeout: timeoutMs, retryOptions: { attempts: 1 } },
  });
  const schema = z.toJSONSchema(Extraction, { target: 'draft-7' });
  delete schema.$schema;
  return async (maskedText, signal) => {
    // Constrain selection to this request's masked references. The model must
    // never invent or repair a phone number, even when interpreting prose.
    const phoneRefs = [...new Set(maskedText.match(/\[TEL_[a-f0-9-]+\]/g) || [])];
    const requestSchema = {
      ...schema,
      properties: {
        ...schema.properties,
        phoneRef: { anyOf: [{ type: 'null' }, ...(phoneRefs.length ? [{ type: 'string', enum: phoneRefs }] : [])] },
      },
    };
    const result = await client.models.generateContent({
      model, contents: maskedText,
      config: { systemInstruction: instructions, responseMimeType: 'application/json', responseJsonSchema: requestSchema, abortSignal: signal },
    });
    if (result.candidates?.[0]?.finishReason !== 'STOP' || !result.text?.trim()) throw new Error('AI_NO_USABLE_OUTPUT');
    try {
      return JSON.parse(result.text);
    } catch {
      throw new Error('AI_INVALID_OUTPUT');
    }
  };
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
