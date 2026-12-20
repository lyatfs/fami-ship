CREATE TABLE IF NOT EXISTS ai_user_credentials (
  usercode text PRIMARY KEY REFERENCES users(usercode) ON DELETE CASCADE,
  encryptedkey text NOT NULL,
  keyfingerprint text NOT NULL,
  lastfour text NOT NULL,
  updatedat timestamptz NOT NULL DEFAULT now()
);
