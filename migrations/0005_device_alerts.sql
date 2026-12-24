-- iPhone alerts: which Apple push server a token belongs to.
-- Deliveries share push_deliveries with browser push, keyed by the hashed token.
-- Location is city-level only: lat/lon are the selected city's centroid.
ALTER TABLE devices ADD COLUMN environment TEXT NOT NULL DEFAULT 'production';
ALTER TABLE devices ADD COLUMN updated_at INTEGER;
ALTER TABLE devices ADD COLUMN last_notified_at INTEGER;
