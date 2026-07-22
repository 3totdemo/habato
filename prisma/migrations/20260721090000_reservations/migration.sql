-- ══════════════════════════════════════════════════════════════════════════
-- ĐƠN ĐẶT TRƯỚC & TIỀN CỌC
--
-- 🔴 Tiền cọc KHÔNG phải doanh thu. Bảng này TÁCH HẲN khỏi orders để không
--    bao giờ lọt vào báo cáo doanh thu — nhưng vẫn được cộng vào Dòng tiền
--    và báo cáo hình thức thanh toán, vì tiền có vào két thật.
-- Toàn bộ là bảng MỚI, KHÔNG đụng một dòng dữ liệu cũ nào.
-- ══════════════════════════════════════════════════════════════════════════

CREATE TYPE "ReservationStatus" AS ENUM (
  'CONSULTING', 'DEPOSITED', 'READY', 'COMPLETED', 'CANCELLED', 'EXPIRED'
);
CREATE TYPE "ReservationPaymentType" AS ENUM ('DEPOSIT', 'REFUND');

CREATE TABLE "reservations" (
  "id"            TEXT NOT NULL,
  "code"          TEXT NOT NULL,
  "customer_id"   TEXT NOT NULL,
  "branch_id"     TEXT NOT NULL,
  "staff_id"      TEXT NOT NULL,
  "status"        "ReservationStatus" NOT NULL DEFAULT 'CONSULTING',
  "product_id"    TEXT,
  "unit_id"       TEXT,
  "want_note"     TEXT NOT NULL,
  "quoted_price"  INTEGER NOT NULL DEFAULT 0,
  "deposit_total" INTEGER NOT NULL DEFAULT 0,
  "refund_total"  INTEGER NOT NULL DEFAULT 0,
  "expected_date" TIMESTAMP(3),
  "hold_until"    TIMESTAMP(3),
  "order_id"      TEXT,
  "cancel_reason" TEXT,
  "note"          TEXT,
  "created_at"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completed_at"  TIMESTAMP(3),
  CONSTRAINT "reservations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "reservations_code_key"     ON "reservations"("code");
CREATE UNIQUE INDEX "reservations_unit_id_key"  ON "reservations"("unit_id");
CREATE UNIQUE INDEX "reservations_order_id_key" ON "reservations"("order_id");
CREATE INDEX "reservations_status_hold_until_idx"   ON "reservations"("status", "hold_until");
CREATE INDEX "reservations_customer_id_status_idx"  ON "reservations"("customer_id", "status");
CREATE INDEX "reservations_branch_id_created_at_idx" ON "reservations"("branch_id", "created_at");

ALTER TABLE "reservations"
  ADD CONSTRAINT "reservations_customer_id_fkey"
  FOREIGN KEY ("customer_id") REFERENCES "customers"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "reservation_payments" (
  "id"             TEXT NOT NULL,
  "reservation_id" TEXT NOT NULL,
  "type"           "ReservationPaymentType" NOT NULL,
  "amount"         INTEGER NOT NULL,
  "method"         "PaymentMethod" NOT NULL DEFAULT 'CASH',
  "staff_id"       TEXT NOT NULL,
  "note"           TEXT,
  "paid_at"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "reservation_payments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "reservation_payments_reservation_id_idx" ON "reservation_payments"("reservation_id");
CREATE INDEX "reservation_payments_paid_at_type_idx"   ON "reservation_payments"("paid_at", "type");

ALTER TABLE "reservation_payments"
  ADD CONSTRAINT "reservation_payments_reservation_id_fkey"
  FOREIGN KEY ("reservation_id") REFERENCES "reservations"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
