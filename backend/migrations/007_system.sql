CREATE TABLE status_catalog (
  objecttype varchar(32) NOT NULL,
  statuscode varchar(32) NOT NULL,
  statusname text NOT NULL,
  isterminal boolean NOT NULL DEFAULT false,
  description text,
  PRIMARY KEY (objecttype, statuscode)
);

CREATE TABLE status_transitions (
  objecttype varchar(32) NOT NULL,
  fromstatuscode varchar(32) NOT NULL,
  tostatuscode varchar(32) NOT NULL,
  allowedrolecode varchar(32) REFERENCES roles,
  conditiondescription text NOT NULL DEFAULT '',
  PRIMARY KEY (objecttype, fromstatuscode, tostatuscode),
  FOREIGN KEY (objecttype, fromstatuscode) REFERENCES status_catalog (objecttype, statuscode),
  FOREIGN KEY (objecttype, tostatuscode) REFERENCES status_catalog (objecttype, statuscode)
);
CREATE INDEX status_transitions_to_idx ON status_transitions (objecttype, tostatuscode);

CREATE TABLE audit_logs (
  id bigserial PRIMARY KEY,
  action varchar(64) NOT NULL,
  usercode varchar(32),
  at timestamptz NOT NULL DEFAULT now(),
  entity text NOT NULL DEFAULT '',
  detail jsonb
);
CREATE INDEX audit_logs_at_idx ON audit_logs (at);

CREATE TABLE idempotency_keys (
  usercode varchar(32) NOT NULL,
  operation varchar(64) NOT NULL,
  key varchar(128) NOT NULL,
  requesthash char(64) NOT NULL,
  status integer NOT NULL,
  response jsonb NOT NULL,
  createdat timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (usercode, operation, key)
);
