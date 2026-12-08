-- Day close, extra charges on guest bills, and photos for found items. Additive only.

DO $$ BEGIN
  CREATE TYPE "BookingChargeCategory" AS ENUM ('MINIBAR', 'FOOD', 'LAUNDRY', 'TRANSPORT', 'OTHER');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Extra charges added to a guest's bill. They raise the booking total; voided rows stay for audit.
CREATE TABLE IF NOT EXISTS booking_charges (
  id                  TEXT PRIMARY KEY,
  booking_id          TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  property_id         TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  category            "BookingChargeCategory" NOT NULL,
  description         TEXT NOT NULL,
  quantity            INTEGER NOT NULL DEFAULT 1,
  unit_price          DECIMAL(10,2) NOT NULL,
  amount              DECIMAL(10,2) NOT NULL,
  charged_on          DATE NOT NULL,
  created_by_user_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  voided_at           TIMESTAMP(3),
  voided_by_user_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
  void_reason         TEXT
);
CREATE INDEX IF NOT EXISTS booking_charges_booking_id_idx ON booking_charges(booking_id);
CREATE INDEX IF NOT EXISTS booking_charges_property_id_charged_on_idx ON booking_charges(property_id, charged_on);

-- One close per property per business day. A reopened close keeps its row (reopened_at set).
CREATE TABLE IF NOT EXISTS day_closes (
  id                    TEXT PRIMARY KEY,
  property_id           TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  business_date         DATE NOT NULL,
  opening_cash          DECIMAL(12,2) NOT NULL DEFAULT 0,
  cash_expected         DECIMAL(12,2) NOT NULL,
  cash_counted          DECIMAL(12,2) NOT NULL,
  difference            DECIMAL(12,2) NOT NULL,
  summary               JSONB NOT NULL,
  note                  TEXT,
  closed_by_user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
  closed_at             TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reopened_at           TIMESTAMP(3),
  reopened_by_user_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
  reopen_reason         TEXT
);
CREATE INDEX IF NOT EXISTS day_closes_property_id_business_date_idx ON day_closes(property_id, business_date);
-- Only one active (not reopened) close per day.
CREATE UNIQUE INDEX IF NOT EXISTS day_closes_one_active_per_day
  ON day_closes(property_id, business_date) WHERE reopened_at IS NULL;

-- Photos of found items, kept private in the database (served only through the signed-in API).
CREATE TABLE IF NOT EXISTS lost_found_photos (
  id          TEXT PRIMARY KEY,
  item_id     TEXT NOT NULL REFERENCES lost_found_items(id) ON DELETE CASCADE,
  data_url    TEXT NOT NULL,
  bytes       INTEGER NOT NULL,
  created_at  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS lost_found_photos_item_id_idx ON lost_found_photos(item_id);
