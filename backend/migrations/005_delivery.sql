CREATE TABLE delivery_tasks (
  deliverytaskcode varchar(32) PRIMARY KEY,
  parcelcode varchar(32) NOT NULL REFERENCES parcels,
  shipperusercode varchar(32) NOT NULL REFERENCES users,
  assignedbyusercode varchar(32) NOT NULL REFERENCES users,
  assigneddate timestamptz NOT NULL,
  deliveryorder integer NOT NULL,
  taskstatus varchar(20) NOT NULL CHECK (taskstatus IN ('ASSIGNED','IN_PROGRESS','COMPLETED','FAILED','CANCELLED')),
  returnedtofacilityat timestamptz,
  returnedtofacilitybyusercode varchar(32) REFERENCES users
);
CREATE UNIQUE INDEX delivery_tasks_active_uq ON delivery_tasks (parcelcode) WHERE taskstatus IN ('ASSIGNED','IN_PROGRESS');
CREATE INDEX delivery_tasks_shipper_idx ON delivery_tasks (shipperusercode, taskstatus);

CREATE TABLE delivery_attempts (
  deliveryattemptcode varchar(32) PRIMARY KEY,
  deliverytaskcode varchar(32) NOT NULL REFERENCES delivery_tasks,
  deliverytime timestamptz NOT NULL,
  deliveryresult varchar(16) NOT NULL CHECK (deliveryresult IN ('SUCCESS','FAILED')),
  failurereason text NOT NULL DEFAULT '',
  deliveryproof text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  amountcollected bigint NOT NULL DEFAULT 0 CHECK (amountcollected >= 0),
  collectionmethod varchar(20) NOT NULL DEFAULT 'CASH',
  collectedat timestamptz,
  updatedbyusercode varchar(32) REFERENCES users
);
CREATE INDEX delivery_attempts_task_idx ON delivery_attempts (deliverytaskcode);

CREATE TABLE return_requests (
  returnrequestcode varchar(32) PRIMARY KEY,
  shipmentcode varchar(32) NOT NULL REFERENCES shipments,
  parcelcode varchar(32) NOT NULL REFERENCES parcels,
  deliveryattemptcode varchar(32) REFERENCES delivery_attempts,
  returnreason text NOT NULL CHECK (returnreason <> ''),
  returnfacilitycode varchar(32) NOT NULL REFERENCES facilities,
  returnrecipienttype varchar(16) NOT NULL,
  returnaddress text NOT NULL DEFAULT '',
  returnfee bigint CHECK (returnfee >= 0),
  returnfeepayer varchar(16) NOT NULL CHECK (returnfeepayer IN ('SHOP','RECEIVER')),
  createdat timestamptz NOT NULL,
  createdbyusercode varchar(32) REFERENCES users,
  approvedbyusercode varchar(32) REFERENCES users,
  approvedat timestamptz,
  returnstatus varchar(20) NOT NULL CHECK (returnstatus IN ('REQUESTED','APPROVED','REJECTED','IN_TRANSIT','AT_RETURN_FACILITY','COMPLETED','CANCELLED'))
);
CREATE UNIQUE INDEX return_requests_active_uq ON return_requests (parcelcode) WHERE returnstatus NOT IN ('REJECTED','CANCELLED','COMPLETED');

CREATE TABLE return_handovers (
  returnhandovercode varchar(32) PRIMARY KEY,
  returnrequestcode varchar(32) NOT NULL REFERENCES return_requests,
  facilitycode varchar(32) NOT NULL REFERENCES facilities,
  recipienttype varchar(16) NOT NULL,
  recipientname text,
  recipientphone varchar(20),
  receivedbyname text NOT NULL,
  receivedbyphone varchar(20) NOT NULL DEFAULT '',
  handedoverbyusercode varchar(32) NOT NULL REFERENCES users,
  handedoverat timestamptz NOT NULL,
  handoverproof text NOT NULL DEFAULT '',
  handoverstatus varchar(16) NOT NULL CHECK (handoverstatus IN ('PENDING','CONFIRMED','REJECTED'))
);

CREATE TABLE incidents (
  incidentcode varchar(32) PRIMARY KEY,
  parcelcode varchar(32) NOT NULL REFERENCES parcels,
  incidenttype text NOT NULL,
  description text NOT NULL CHECK (description <> ''),
  reportedbyusercode varchar(32) NOT NULL REFERENCES users,
  reportedat timestamptz NOT NULL,
  assignedusercode varchar(32) REFERENCES users,
  incidentstatus varchar(16) NOT NULL CHECK (incidentstatus IN ('OPEN','IN_PROGRESS','RESOLVED','CLOSED')),
  resolution text NOT NULL DEFAULT '',
  resolvedbyusercode varchar(32) REFERENCES users,
  resolvedat timestamptz,
  blocksflow boolean NOT NULL DEFAULT false
);
CREATE INDEX incidents_parcel_idx ON incidents (parcelcode, incidentstatus);
