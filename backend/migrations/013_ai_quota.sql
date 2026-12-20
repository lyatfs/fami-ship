-- A confirmed provider block survives restarts until an operator verifies the reset.
CREATE TABLE IF NOT EXISTS ai_quota (
  provider text PRIMARY KEY,
  reason text CHECK (reason IN ('AI_QUOTA_EXHAUSTED', 'AI_CREDITS_EXHAUSTED')),
  blockedat timestamptz
);
INSERT INTO ai_quota (provider) VALUES ('gemini') ON CONFLICT (provider) DO NOTHING;
