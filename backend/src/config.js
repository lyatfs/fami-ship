import 'dotenv/config';

export const config = {
  host: process.env.HOST || '127.0.0.1',
  port: Number(process.env.PORT || 3300),
  databaseUrl: process.env.DATABASE_URL || 'postgres://fami:fami@localhost:5433/fami_ship',
  testDatabaseUrl: process.env.TEST_DATABASE_URL,
  jwtSecret: process.env.JWT_SECRET || 'change-me',
  jwtTtl: process.env.JWT_TTL || '8h',
  ai: {
    enabled: process.env.AI_SHIPMENT_ENABLED === 'true',
    provider: process.env.AI_PROVIDER || 'gemini',
    keyMode: process.env.AI_KEY_MODE || 'user',
    encryptionKey: process.env.AI_KEY_ENCRYPTION_KEY,
    apiKey: process.env.AI_PROVIDER === 'openai' ? process.env.OPENAI_API_KEY : process.env.GEMINI_API_KEY,
    openaiModel: process.env.OPENAI_MODEL || 'gpt-4.1-mini',
    model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
    timeoutMs: Math.max(10000, Math.min(60000, Number(process.env.AI_TIMEOUT_MS) || 30000)),
    userRpm: Math.max(1, Number(process.env.AI_USER_RPM) || 10),
    shopRpm: Math.max(1, Number(process.env.AI_SHOP_RPM) || 30),
  },
};
