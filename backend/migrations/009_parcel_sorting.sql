ALTER TABLE parcels ADD COLUMN nextroutecode varchar(32) REFERENCES routes;
ALTER TABLE parcels ADD COLUMN nextfacilitycode varchar(32) REFERENCES facilities;
ALTER TABLE parcels ADD COLUMN storagelocation text NOT NULL DEFAULT '';
