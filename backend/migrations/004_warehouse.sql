CREATE TABLE trips (
  tripcode varchar(32) PRIMARY KEY,
  routecode varchar(32) NOT NULL REFERENCES routes,
  vehiclecode varchar(32) NOT NULL REFERENCES vehicles,
  scheduleddeparture timestamptz NOT NULL,
  scheduledarrival timestamptz,
  actualdeparture timestamptz,
  actualarrival timestamptz,
  tripstatus varchar(20) NOT NULL CHECK (tripstatus IN ('PLANNED','READY','DEPARTED','ARRIVED','CANCELLED'))
);
CREATE INDEX trips_vehicle_idx ON trips (vehiclecode, tripstatus);

CREATE TABLE trip_parcels (
  tripcode varchar(32) NOT NULL REFERENCES trips,
  parcelcode varchar(32) NOT NULL REFERENCES parcels,
  parceltripstatus varchar(20) NOT NULL CHECK (parceltripstatus IN ('ASSIGNED','LOADED','UNLOADED','REMOVED')),
  loadingtime timestamptz,
  unloadingtime timestamptz,
  position integer NOT NULL DEFAULT 0,
  PRIMARY KEY (tripcode, parcelcode)
);
CREATE INDEX trip_parcels_parcel_idx ON trip_parcels (parcelcode);

CREATE TABLE warehouse_receipts (
  warehousereceiptcode varchar(32) PRIMARY KEY,
  parcelcode varchar(32) NOT NULL REFERENCES parcels,
  facilitycode varchar(32) NOT NULL REFERENCES facilities,
  pickuptaskcode varchar(32) REFERENCES pickup_tasks,
  tripcode varchar(32) REFERENCES trips,
  confirmedbyusercode varchar(32) NOT NULL REFERENCES users,
  receivedat timestamptz NOT NULL,
  parcelcondition varchar(16) NOT NULL CHECK (parcelcondition IN ('NORMAL','DAMAGED')),
  reconciliationresult varchar(20) NOT NULL CHECK (reconciliationresult IN ('MATCHED','MISSING','EXTRA','WRONG_CODE','WRONG_FACILITY','DAMAGED','PENDING_REVIEW')),
  discrepancydescription text NOT NULL DEFAULT '',
  actualweight numeric(10,2) CHECK (actualweight > 0),
  resolvedbyusercode varchar(32) REFERENCES users,
  resolvedat timestamptz,
  -- Demo re-receipts after a failed delivery and return receipts have no source (see docs/deviations.md).
  CHECK (NOT (pickuptaskcode IS NOT NULL AND tripcode IS NOT NULL))
);
CREATE INDEX receipts_facility_idx ON warehouse_receipts (facilitycode, receivedat);
CREATE INDEX receipts_parcel_idx ON warehouse_receipts (parcelcode);
