CREATE TABLE shipments (
  shipmentcode varchar(32) PRIMARY KEY,
  shopcode varchar(32) NOT NULL REFERENCES shops,
  createddate timestamptz NOT NULL,
  ordersource varchar(32) NOT NULL DEFAULT 'DEMO',
  externalordercode varchar(64) NOT NULL DEFAULT '',
  servicetype varchar(32),
  sendercode varchar(32),
  sendername text NOT NULL,
  senderphone varchar(20) NOT NULL,
  senderprovincecode varchar(16),
  senderdistrictcode varchar(16),
  senderaddress text NOT NULL,
  receivercode varchar(32),
  receivername text NOT NULL,
  receiverphone varchar(20) NOT NULL,
  receiverprovincecode varchar(16),
  receiverdistrictcode varchar(16),
  receiveraddress text NOT NULL,
  pickupaddress text NOT NULL,
  deliveryaddress text NOT NULL,
  pickupprovincecode varchar(16),
  pickupdistrictcode varchar(16),
  deliveryprovincecode varchar(16),
  deliverydistrictcode varchar(16),
  shippingfeepayer varchar(16) NOT NULL CHECK (shippingfeepayer IN ('SHOP','RECEIVER')),
  codamount bigint NOT NULL CHECK (codamount >= 0),
  declaredvalue bigint NOT NULL CHECK (declaredvalue >= 0),
  estimatedshippingfee bigint CHECK (estimatedshippingfee >= 0),
  actualshippingfee bigint CHECK (actualshippingfee >= 0),
  shipmentstatus varchar(32) NOT NULL
);
CREATE UNIQUE INDEX shipments_external_uq ON shipments (shopcode, externalordercode) WHERE externalordercode <> '';
CREATE INDEX shipments_shop_idx ON shipments (shopcode, createddate);

CREATE TABLE parcels (
  parcelcode varchar(32) PRIMARY KEY,
  shipmentcode varchar(32) NOT NULL REFERENCES shipments,
  parceldescription text NOT NULL,
  weight numeric(10,2) NOT NULL CHECK (weight > 0),
  length numeric(10,2) NOT NULL CHECK (length > 0),
  width numeric(10,2) NOT NULL CHECK (width > 0),
  height numeric(10,2) NOT NULL CHECK (height > 0),
  parcelcondition varchar(16) NOT NULL CHECK (parcelcondition IN ('NORMAL','DAMAGED')),
  parcelstatus varchar(32) NOT NULL,
  currentfacilitycode varchar(32) REFERENCES facilities,
  finalfacilitycode varchar(32) REFERENCES facilities,
  actualweight numeric(10,2) CHECK (actualweight > 0),
  actuallength numeric(10,2),
  actualwidth numeric(10,2),
  actualheight numeric(10,2),
  measuredbyusercode varchar(32) REFERENCES users,
  measuredat timestamptz
);
CREATE INDEX parcels_shipment_idx ON parcels (shipmentcode);
CREATE INDEX parcels_current_idx ON parcels (currentfacilitycode, parcelstatus);

CREATE TABLE tracking_events (
  trackingeventcode varchar(32) PRIMARY KEY,
  shipmentcode varchar(32) NOT NULL REFERENCES shipments,
  parcelcode varchar(32) REFERENCES parcels,
  eventscope varchar(16) NOT NULL DEFAULT 'PARCEL' CHECK (eventscope IN ('PARCEL','SHIPMENT')),
  eventtype varchar(32) NOT NULL,
  previousstatus varchar(32),
  newstatus varchar(32) NOT NULL,
  occurredat timestamptz NOT NULL,
  performedbyusercode varchar(32) REFERENCES users,
  facilitycode varchar(32),
  tripcode varchar(32),
  ispublic boolean NOT NULL DEFAULT true,
  note text NOT NULL DEFAULT ''
);
CREATE INDEX tracking_shipment_idx ON tracking_events (shipmentcode, occurredat);
CREATE INDEX tracking_parcel_idx ON tracking_events (parcelcode, occurredat);

CREATE TABLE pickup_tasks (
  pickuptaskcode varchar(32) PRIMARY KEY,
  shipmentcode varchar(32) NOT NULL REFERENCES shipments,
  assignedusercode varchar(32) NOT NULL REFERENCES users,
  sourcefacilitycode varchar(32) NOT NULL REFERENCES facilities,
  scheduledpickuptime timestamptz NOT NULL,
  actualpickuptime timestamptz,
  pickupresult varchar(16) CHECK (pickupresult IN ('SUCCESS','FAILED')),
  taskstatus varchar(20) NOT NULL CHECK (taskstatus IN ('ASSIGNED','IN_PROGRESS','PICKED_UP','FAILED','CANCELLED')),
  handoverstatus varchar(20) NOT NULL CHECK (handoverstatus IN ('PENDING','HANDED_OVER','CONFIRMED')),
  handoverat timestamptz,
  note text NOT NULL DEFAULT ''
);
CREATE INDEX pickup_tasks_user_idx ON pickup_tasks (assignedusercode, taskstatus);
CREATE INDEX pickup_tasks_shipment_idx ON pickup_tasks (shipmentcode);

CREATE TABLE pickup_task_parcels (
  pickuptaskcode varchar(32) NOT NULL REFERENCES pickup_tasks,
  parcelcode varchar(32) NOT NULL REFERENCES parcels,
  pickupresult varchar(16),
  PRIMARY KEY (pickuptaskcode, parcelcode)
);
CREATE INDEX pickup_task_parcels_parcel_idx ON pickup_task_parcels (parcelcode);
