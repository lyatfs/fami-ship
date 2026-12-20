-- Share provider blocks across workers and retain any existing quota state.
CREATE TABLE IF NOT EXISTS ai_quota (
  provider text PRIMARY KEY,
  reason text CHECK (reason IN ('AI_QUOTA_EXHAUSTED', 'AI_CREDITS_EXHAUSTED')),
  blockedat timestamptz
);
ALTER TABLE ai_quota ADD COLUMN IF NOT EXISTS retryat timestamptz;
INSERT INTO ai_quota (provider) VALUES ('gemini') ON CONFLICT (provider) DO NOTHING;
