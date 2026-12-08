-- User names, room cleaning history, lost and found, expenses. Additive; safe on a live database.
-- Matches prisma/schema.prisma. Apply with psql, or run `pnpm prisma db push` instead.

-- Staff (non-owner) display name. Owners keep theirs on owners.full_name.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "full_name" TEXT;

-- Last time a room was marked clean, and by whom.
ALTER TABLE "room_units" ADD COLUMN IF NOT EXISTS "last_cleaned_at" TIMESTAMP(3);
ALTER TABLE "room_units" ADD COLUMN IF NOT EXISTS "last_cleaned_by" TEXT;

DO $$ BEGIN
  CREATE TYPE "LostFoundStatus" AS ENUM ('STORED', 'RETURNED', 'DISPOSED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "lost_found_items" (
  "id" TEXT NOT NULL,
  "property_id" TEXT NOT NULL,
  "room_unit_id" TEXT,
  "booking_id" TEXT,
  "description" TEXT NOT NULL,
  "category" TEXT,
  "found_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "found_by_name" TEXT,
  "storage_location" TEXT,
  "status" "LostFoundStatus" NOT NULL DEFAULT 'STORED',
  "guest_name" TEXT,
  "guest_phone" TEXT,
  "returned_to" TEXT,
  "closed_at" TIMESTAMP(3),
  "notes" TEXT,
  "logged_by_user_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "lost_found_items_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "lost_found_items_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "properties"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "lost_found_items_room_unit_id_fkey" FOREIGN KEY ("room_unit_id") REFERENCES "room_units"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "lost_found_items_logged_by_user_id_fkey" FOREIGN KEY ("logged_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "lost_found_items_property_id_status_idx" ON "lost_found_items"("property_id", "status");
CREATE INDEX IF NOT EXISTS "lost_found_items_room_unit_id_idx" ON "lost_found_items"("room_unit_id");

DO $$ BEGIN
  CREATE TYPE "ExpenseCategory" AS ENUM ('SALARIES', 'UTILITIES', 'SUPPLIES', 'MAINTENANCE', 'FOOD_AND_BEVERAGE', 'COMMISSION', 'MARKETING', 'TAXES', 'RENT', 'OTHER');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "expenses" (
  "id" TEXT NOT NULL,
  "property_id" TEXT NOT NULL,
  "category" "ExpenseCategory" NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "paid_on" DATE NOT NULL,
  "mode" "PaymentMode" NOT NULL DEFAULT 'CASH',
  "payee" TEXT,
  "note" TEXT,
  "created_by_user_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMP(3),
  CONSTRAINT "expenses_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "expenses_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "properties"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "expenses_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "expenses_property_id_paid_on_idx" ON "expenses"("property_id", "paid_on");
