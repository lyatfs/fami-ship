import 'dotenv/config';
import { geminiSettings } from './modules/ai/settings.js';

function limit(name, fallback) {
  const value = Number(process.env[name] || fallback);
  if (!Number.isSafeInteger(value) || value < 1 || value > 2147483647) throw new Error(`Cấu hình ${name} không hợp lệ.`);
  return value;
}

const provider = process.env.AI_PROVIDER?.trim() || 'gemini';
const gemini = geminiSettings();
const apiKey = provider === 'openai' ? process.env.OPENAI_API_KEY?.trim() : gemini.apiKey;
const remote = ['gemini', 'openai'].includes(provider);
const enabled = process.env.AI_SHIPMENT_ENABLED === 'true';
const keyMode = process.env.AI_KEY_MODE?.trim() || 'server';
if (!['user', 'server'].includes(keyMode)) throw new Error('AI_KEY_MODE không hợp lệ.');
if (enabled && remote && keyMode === 'server' && !apiKey) console.warn('Thiếu khóa API máy chủ, đã tắt trợ lý tạo vận đơn.');
if (enabled && !remote && provider !== 'fake') console.warn('AI_PROVIDER không hợp lệ, đã tắt trợ lý tạo vận đơn.');

export const config = {
  host: process.env.HOST || '127.0.0.1',
  port: Number(process.env.PORT || 3300),
  databaseUrl: process.env.DATABASE_URL || 'postgres://fami:fami@localhost:5433/fami_ship',
  testDatabaseUrl: process.env.TEST_DATABASE_URL,
  jwtSecret: process.env.JWT_SECRET || 'change-me',
  jwtTtl: process.env.JWT_TTL || '8h',
  publicLimits: {
    loginIp: limit('LOGIN_IP_RPM', 30), loginAccount: limit('LOGIN_ACCOUNT_RPM', 10),
    trackingIp: limit('TRACKING_IP_RPM', 60), trackingCode: limit('TRACKING_CODE_RPM', 20),
  },
  ai: {
    enabled: enabled && (provider === 'fake' || (remote && (keyMode === 'user' || Boolean(apiKey)))),
    provider, ...gemini, apiKey, keyMode, encryptionKey: process.env.AI_KEY_ENCRYPTION_KEY,
    openaiModel: process.env.OPENAI_MODEL?.trim() || 'gpt-6-luna',
    maxConcurrency: limit('AI_MAX_CONCURRENCY', 1),
    fallbackOnServerError: process.env.AI_FALLBACK_ON_5XX === 'true',
    httpRpm: limit('AI_HTTP_RPM', 60),
    keyVersion: limit('AI_KEY_VERSION', 1),
    oldKeys: process.env.AI_PREVIOUS_KEYS || '',
    userRpm: limit('AI_USER_RPM', 10), shopRpm: limit('AI_SHOP_RPM', 30),
  },
};
