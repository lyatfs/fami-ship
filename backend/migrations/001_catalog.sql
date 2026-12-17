CREATE TABLE shops (
  shopcode varchar(32) PRIMARY KEY,
  shopname text NOT NULL CHECK (shopname <> ''),
  contactname text,
  contactphone varchar(20),
  defaultpickupaddress text,
  cooperationstatus varchar(20) NOT NULL DEFAULT 'ACTIVE' CHECK (cooperationstatus IN ('ACTIVE','INACTIVE'))
);

CREATE TABLE facilities (
  facilitycode varchar(32) PRIMARY KEY,
  facilityname text NOT NULL,
  facilitytype varchar(32) NOT NULL DEFAULT 'WAREHOUSE',
  provincecode varchar(16) NOT NULL,
  districtcode varchar(16),
  address text,
  operatingstatus varchar(20) NOT NULL DEFAULT 'ACTIVE' CHECK (operatingstatus IN ('ACTIVE','INACTIVE'))
);

CREATE TABLE service_areas (
  serviceareacode varchar(32) PRIMARY KEY,
  provincecode varchar(16) NOT NULL,
  provincename text NOT NULL,
  districtcode varchar(16),
  districtname text,
  facilitycode varchar(32) REFERENCES facilities,
  serviceareatype varchar(20) NOT NULL DEFAULT 'BOTH' CHECK (serviceareatype IN ('PICKUP','DELIVERY','BOTH')),
  serviceareastatus varchar(20) NOT NULL DEFAULT 'ACTIVE' CHECK (serviceareastatus IN ('ACTIVE','INACTIVE'))
);

CREATE TABLE routes (
  routecode varchar(32) PRIMARY KEY,
  sourcefacilitycode varchar(32) NOT NULL REFERENCES facilities,
  destinationfacilitycode varchar(32) NOT NULL REFERENCES facilities,
  distance numeric(10,2),
  estimatedtraveltime numeric(10,2),
  routestatus varchar(20) NOT NULL DEFAULT 'ACTIVE' CHECK (routestatus IN ('ACTIVE','INACTIVE')),
  CHECK (sourcefacilitycode <> destinationfacilitycode)
);

CREATE TABLE vehicles (
  vehiclecode varchar(32) PRIMARY KEY,
  vehicletype text NOT NULL,
  payloadcapacity numeric(10,2) NOT NULL CHECK (payloadcapacity > 0),
  volumecapacity numeric(10,2) NOT NULL CHECK (volumecapacity > 0),
  vehiclestatus varchar(20) NOT NULL CHECK (vehiclestatus IN ('AVAILABLE','IN_USE','MAINTENANCE','INACTIVE'))
);
