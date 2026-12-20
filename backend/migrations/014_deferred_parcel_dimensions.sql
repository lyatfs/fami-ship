-- A Shop may declare weight only. Warehouse measurements live in actual*.
ALTER TABLE parcels
  ALTER COLUMN length DROP NOT NULL,
  ALTER COLUMN width DROP NOT NULL,
  ALTER COLUMN height DROP NOT NULL,
  ADD CONSTRAINT parcel_declared_size_complete
    CHECK (num_nonnulls(length, width, height) IN (0, 3));
