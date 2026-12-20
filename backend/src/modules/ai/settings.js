// Shared by the HTTP API and the standalone extractor. The first releases
// of the API used AI_MODEL, so keep accepting it on existing installations.
export function geminiSettings(env = process.env) {
  const timeout = Number(env.AI_TIMEOUT_MS);
  return {
    apiKey: env.GEMINI_API_KEY?.trim(),
    model: env.GEMINI_MODEL?.trim() || env.AI_MODEL?.trim() || 'gemini-3.5-flash-lite',
    timeoutMs: Number.isSafeInteger(timeout) && timeout > 0
      ? Math.max(10_000, Math.min(60_000, timeout))
      : 30_000,
  };
}
