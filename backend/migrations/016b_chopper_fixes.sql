-- Scope and lifetime of quota blocks survive restarts.
UPDATE ai_quota SET retryat=now()+interval '15 minutes' WHERE reason IS NOT NULL AND retryat IS NULL;
ALTER TABLE ai_quota ADD CONSTRAINT quota_has_retry CHECK (reason IS NULL OR retryat IS NOT NULL);
CREATE TABLE ai_call_counts (
  scope text PRIMARY KEY,
  minute timestamptz NOT NULL,
  calls integer NOT NULL
);

ALTER TABLE ai_user_credentials ADD COLUMN provider text CHECK (provider IN ('gemini','openai'));
ALTER TABLE ai_user_credentials ADD COLUMN keyversion integer NOT NULL DEFAULT 1 CHECK(keyversion>0);
-- Preserve legitimate existing keys. The reader validates their format before sending.
UPDATE ai_user_credentials SET provider=split_part(keyfingerprint,':',1)
  WHERE split_part(keyfingerprint,':',1) IN ('openai','gemini');

-- Approved ward names mapped to existing zones, never inferred from a province alone.
CREATE TABLE service_area_wards (
  serviceareacode varchar(32) NOT NULL REFERENCES service_areas ON DELETE CASCADE,
  wardname text NOT NULL CHECK (btrim(wardname)<>''),
  validfrom date NOT NULL,
  validuntil date CHECK(validuntil>validfrom),
  PRIMARY KEY (serviceareacode,wardname,validfrom)
);

CREATE TABLE shop_form_quotes (
  quoteid uuid PRIMARY KEY,
  usercode text NOT NULL,
  shopcode text NOT NULL,
  inputs jsonb NOT NULL,
  policy jsonb NOT NULL,
  expiresat timestamptz NOT NULL
);
CREATE INDEX shop_form_quotes_expiry ON shop_form_quotes(expiresat);
