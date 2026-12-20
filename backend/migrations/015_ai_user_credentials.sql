ALTER TABLE ai_quota DROP CONSTRAINT IF EXISTS ai_quota_reason_check;
ALTER TABLE ai_quota ADD CONSTRAINT ai_quota_reason_check CHECK (reason IN ('AI_QUOTA_EXHAUSTED', 'AI_CREDITS_EXHAUSTED', 'AI_RATE_LIMITED'));

CREATE TABLE IF NOT EXISTS ai_user_credentials (
  usercode text PRIMARY KEY REFERENCES users(usercode) ON DELETE CASCADE,
  encryptedkey text NOT NULL,
  keyfingerprint text NOT NULL,
  lastfour text NOT NULL,
  updatedat timestamptz NOT NULL DEFAULT now()
);
