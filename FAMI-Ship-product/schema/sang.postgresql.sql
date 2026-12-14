-- PostgreSQL migration draft for Sang's module.
-- Requires shared tables "Parcel", "Shipment", "User", "Facility" to exist
-- with the code columns shown in the project data dictionary. Align exact
-- names/types with Hong Anh's shared migration before applying.
-- Not used by the browser-only demo.

CREATE TABLE IF NOT EXISTS "DeliveryTask" (
  deliverytaskcode varchar(36) PRIMARY KEY,
  parcelcode varchar(36) NOT NULL REFERENCES "Parcel"(parcelcode),
  shipperusercode varchar(36) NOT NULL REFERENCES "User"(usercode),
  assignedbyusercode varchar(36) NOT NULL REFERENCES "User"(usercode),
  assigneddate timestamptz NOT NULL,
  deliveryorder integer NOT NULL CHECK (deliveryorder > 0),
  taskstatus varchar(24) NOT NULL CHECK (taskstatus IN ('ASSIGNED','IN_PROGRESS','COMPLETED','FAILED','CANCELLED')),
  handedoverat timestamptz,
  handedoverbyusercode varchar(36) REFERENCES "User"(usercode),
  returnedtofacilityat timestamptz,
  returnedtofacilitybyusercode varchar(36) REFERENCES "User"(usercode),
  cancelreason text,
  CHECK ((handedoverat IS NULL) = (handedoverbyusercode IS NULL)),
  CHECK ((returnedtofacilityat IS NULL) = (returnedtofacilitybyusercode IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS delivery_task_one_active_per_parcel
  ON "DeliveryTask" (parcelcode) WHERE taskstatus IN ('ASSIGNED','IN_PROGRESS');
CREATE INDEX IF NOT EXISTS delivery_task_shipper_status
  ON "DeliveryTask" (shipperusercode,taskstatus);

CREATE TABLE IF NOT EXISTS "DeliveryAttempt" (
  deliveryattemptcode varchar(36) PRIMARY KEY,
  deliverytaskcode varchar(36) NOT NULL REFERENCES "DeliveryTask"(deliverytaskcode),
  deliverytime timestamptz NOT NULL,
  deliveryresult varchar(12) NOT NULL CHECK (deliveryresult IN ('SUCCESS','FAILED')),
  failurereason text,
  deliveryproof text,
  note text,
  amountcollected numeric(18,2) NOT NULL DEFAULT 0 CHECK (amountcollected >= 0),
  collectionmethod varchar(24),
  collectedat timestamptz,
  updatedbyusercode varchar(36) NOT NULL REFERENCES "User"(usercode),
  CHECK (deliveryresult <> 'FAILED' OR nullif(trim(failurereason),'') IS NOT NULL),
  CHECK (deliveryresult <> 'SUCCESS' OR nullif(trim(deliveryproof),'') IS NOT NULL),
  CHECK (amountcollected = 0 OR (collectionmethod IS NOT NULL AND collectedat IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS delivery_attempt_task_time
  ON "DeliveryAttempt" (deliverytaskcode,deliverytime);

CREATE TABLE IF NOT EXISTS "ReturnRequest" (
  returnrequestcode varchar(36) PRIMARY KEY,
  shipmentcode varchar(36) NOT NULL REFERENCES "Shipment"(shipmentcode),
  parcelcode varchar(36) NOT NULL REFERENCES "Parcel"(parcelcode),
  deliveryattemptcode varchar(36) REFERENCES "DeliveryAttempt"(deliveryattemptcode),
  returnreason text NOT NULL CHECK (length(trim(returnreason)) > 0),
  returnfacilitycode varchar(36) NOT NULL REFERENCES "Facility"(facilitycode),
  returnrecipienttype varchar(24) NOT NULL,
  returnaddress text NOT NULL CHECK (length(trim(returnaddress)) > 0),
  returnfee numeric(18,2) CHECK (returnfee >= 0),
  returnfeepayer varchar(12) NOT NULL CHECK (returnfeepayer IN ('SHOP','RECEIVER')),
  createdat timestamptz NOT NULL,
  createdbyusercode varchar(36) NOT NULL REFERENCES "User"(usercode),
  approvedbyusercode varchar(36) REFERENCES "User"(usercode),
  approvedat timestamptz,
  returnstatus varchar(30) NOT NULL CHECK (returnstatus IN ('REQUESTED','APPROVED','REJECTED','IN_TRANSIT','AT_RETURN_FACILITY','COMPLETED','CANCELLED')),
  cancelreason text,
  CHECK ((approvedbyusercode IS NULL) = (approvedat IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS return_request_one_active_per_parcel
  ON "ReturnRequest" (parcelcode)
  WHERE returnstatus IN ('REQUESTED','APPROVED','IN_TRANSIT','AT_RETURN_FACILITY','COMPLETED');
CREATE INDEX IF NOT EXISTS return_request_status
  ON "ReturnRequest" (returnstatus,createdat);

CREATE TABLE IF NOT EXISTS "Incident" (
  incidentcode varchar(36) PRIMARY KEY,
  parcelcode varchar(36) NOT NULL REFERENCES "Parcel"(parcelcode),
  incidenttype varchar(80) NOT NULL CHECK (length(trim(incidenttype)) > 0),
  description text NOT NULL CHECK (length(trim(description)) > 0),
  reportedbyusercode varchar(36) NOT NULL REFERENCES "User"(usercode),
  reportedat timestamptz NOT NULL,
  assignedusercode varchar(36) REFERENCES "User"(usercode),
  incidentstatus varchar(20) NOT NULL CHECK (incidentstatus IN ('OPEN','IN_PROGRESS','RESOLVED','CLOSED')),
  resolution text,
  resolvedbyusercode varchar(36) REFERENCES "User"(usercode),
  resolvedat timestamptz,
  blocksflow boolean NOT NULL DEFAULT false,
  CHECK ((resolvedbyusercode IS NULL) = (resolvedat IS NULL)),
  CHECK (incidentstatus NOT IN ('RESOLVED','CLOSED') OR
    (resolvedbyusercode IS NOT NULL AND nullif(trim(resolution),'') IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS incident_parcel_blocking
  ON "Incident" (parcelcode,incidentstatus,blocksflow);

CREATE TABLE IF NOT EXISTS "SangOutbox" (
  eventid varchar(36) PRIMARY KEY,
  eventtype varchar(40) NOT NULL CHECK (eventtype = 'DELIVERY_COMPLETED'),
  shipmentcode varchar(36) NOT NULL REFERENCES "Shipment"(shipmentcode),
  schemaversion integer NOT NULL CHECK (schemaversion > 0),
  occurredat timestamptz NOT NULL,
  payload jsonb NOT NULL,
  dispatchstatus varchar(16) NOT NULL DEFAULT 'PENDING'
    CHECK (dispatchstatus IN ('PENDING','SENT','FAILED')),
  UNIQUE (eventtype,shipmentcode)
);
