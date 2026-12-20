ALTER TABLE shops ADD COLUMN defaultpickupprovincecode varchar(16);
ALTER TABLE shops ADD COLUMN defaultpickupdistrictcode varchar(16);
ALTER TABLE shops ADD COLUMN defaultordersource varchar(64) NOT NULL DEFAULT 'MANUAL';
