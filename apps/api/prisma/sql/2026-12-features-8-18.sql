-- Features 9, 10, 14: additive schema changes. Safe to run on a live database.
-- Matches prisma/schema.prisma. Apply with psql, or run `pnpm prisma db push` instead.

-- 9. Invoices: cancellation invoices, a queued state, guest/agency mode on each invoice.
ALTER TYPE "InvoiceType" ADD VALUE IF NOT EXISTS 'CANCELLATION';
ALTER TYPE "InvoiceStatus" ADD VALUE IF NOT EXISTS 'QUEUED' BEFORE 'GENERATING';
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "is_agency_mode" BOOLEAN NOT NULL DEFAULT false;

-- 14. Notifications: approval, rejection and announcement types.
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'ANNOUNCEMENT';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'APPROVAL';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'REJECTION';

-- 10. Gateway records linked to the ledger.
ALTER TABLE "payment_transactions" ADD COLUMN IF NOT EXISTS "booking_id" TEXT;
ALTER TABLE "payment_transactions" ADD COLUMN IF NOT EXISTS "payment_id" TEXT;
ALTER TABLE "payment_transactions" ADD COLUMN IF NOT EXISTS "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE UNIQUE INDEX IF NOT EXISTS "payment_transactions_payment_id_key" ON "payment_transactions"("payment_id");
CREATE INDEX IF NOT EXISTS "payment_transactions_booking_id_idx" ON "payment_transactions"("booking_id");
CREATE INDEX IF NOT EXISTS "payment_transactions_gateway_transaction_id_idx" ON "payment_transactions"("gateway_transaction_id");

-- 10. Append-only ledger enforced by the database: payments can never be edited.
-- Deletes are blocked too, except when a maintenance script opts in with:
--   SET LOCAL app.allow_payment_delete = 'on';
-- (needed by prisma/seed.ts / reseed.ts, and by hard-deleting a booking, which cascades).
CREATE OR REPLACE FUNCTION payments_append_only() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'payments are append-only: record a new (negative) row instead of editing %', OLD.id;
  END IF;
  IF current_setting('app.allow_payment_delete', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'payments are append-only: deleting % is not allowed', OLD.id;
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS payments_append_only ON "payments";
CREATE TRIGGER payments_append_only
  BEFORE UPDATE OR DELETE ON "payments"
  FOR EACH ROW EXECUTE FUNCTION payments_append_only();
