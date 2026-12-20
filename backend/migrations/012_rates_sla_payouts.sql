-- Preserve historical charges and deadlines. Only new orders get a policy snapshot.
ALTER TABLE shipments
  ADD COLUMN pricingpolicy jsonb,
  ADD COLUMN billablekg numeric(12,2) CHECK (billablekg > 0),
  ADD COLUMN deliverydueat timestamptz,
  ADD COLUMN deliveredat timestamptz;

CREATE INDEX shipments_created_idx ON shipments (createddate, shipmentcode);
CREATE INDEX shipments_due_idx ON shipments (deliverydueat) WHERE deliverydueat IS NOT NULL;
CREATE INDEX delivery_tasks_parcel_shipper_idx ON delivery_tasks (parcelcode, shipperusercode);
CREATE INDEX returns_facility_idx ON return_requests (returnfacilitycode, parcelcode);
CREATE INDEX events_recent_idx ON tracking_events (occurredat DESC, trackingeventcode DESC);

CREATE TABLE payout_attempts (
  reference varchar(64) PRIMARY KEY,
  settlementcode varchar(32) NOT NULL REFERENCES settlements,
  shopcode varchar(32) NOT NULL REFERENCES shops,
  amount bigint NOT NULL CHECK (amount >= 0),
  currency char(3) NOT NULL DEFAULT 'VND' CHECK (currency='VND'),
  provider varchar(32) NOT NULL,
  status varchar(16) NOT NULL CHECK (status IN ('PENDING','SUCCEEDED','FAILED')),
  providerreference varchar(128),
  requestedby varchar(32) NOT NULL REFERENCES users,
  requestedat timestamptz NOT NULL DEFAULT now(),
  completedat timestamptz,
  CHECK ((status='PENDING') = (completedat IS NULL)),
  UNIQUE(provider, providerreference)
);
CREATE UNIQUE INDEX payout_active_idx ON payout_attempts (settlementcode) WHERE status <> 'FAILED';
CREATE INDEX payout_history_idx ON payout_attempts (settlementcode, requestedat DESC);
