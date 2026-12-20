CREATE TABLE IF NOT EXISTS ai_quota (
  provider text PRIMARY KEY,
  reason text,
  blockedat timestamptz
);
ALTER TABLE ai_quota DROP CONSTRAINT IF EXISTS ai_quota_reason_check;
ALTER TABLE ai_quota ADD CONSTRAINT ai_quota_reason_check CHECK (reason IN ('AI_QUOTA_EXHAUSTED','AI_CREDITS_EXHAUSTED','AI_RATE_LIMITED'));
ALTER TABLE ai_quota ADD COLUMN IF NOT EXISTS retryat timestamptz;
ALTER TABLE ai_quota ADD COLUMN IF NOT EXISTS leaseowner uuid;
ALTER TABLE ai_quota ADD COLUMN IF NOT EXISTS leaseuntil timestamptz;
INSERT INTO ai_quota(provider) VALUES ('gemini') ON CONFLICT DO NOTHING;
-- Legacy daily blocks get their next Pacific midnight; credits stay locked.
UPDATE ai_quota SET retryat=((date_trunc('day',now() AT TIME ZONE 'America/Los_Angeles') + interval '1 day') AT TIME ZONE 'America/Los_Angeles')
WHERE reason='AI_QUOTA_EXHAUSTED' AND retryat IS NULL;
