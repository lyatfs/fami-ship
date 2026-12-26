-- Short-lived slots for model calls. No row stays locked while waiting for a provider.
CREATE TABLE llm_leases (
  leaseid uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL,
  acquiredat timestamptz NOT NULL DEFAULT now(),
  expiresat timestamptz NOT NULL
);
CREATE INDEX llm_leases_scope_idx ON llm_leases (scope, expiresat);
