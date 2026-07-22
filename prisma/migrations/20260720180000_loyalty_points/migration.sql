-- ══════════════════════════════════════════════════════════════════════════
-- CHƯƠNG TRÌNH TÍCH ĐIỂM
--   1 điểm = 1.500đ · Máy 300k/điểm · Phụ kiện & sửa 100k/điểm
-- Toàn bộ cột thêm mới đều có giá trị mặc định → KHÔNG đụng dữ liệu cũ.
-- ══════════════════════════════════════════════════════════════════════════

CREATE TYPE "PointType" AS ENUM (
  'EARN', 'REDEEM', 'REFERRAL', 'REVOKE', 'EXPIRE', 'ADJUST'
);

-- Số dư điểm + người giới thiệu
ALTER TABLE "customers" ADD COLUMN "points"           INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "customers" ADD COLUMN "referred_by_id"   TEXT;

-- Điểm gắn với từng đơn
ALTER TABLE "orders" ADD COLUMN "points_earned" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "orders" ADD COLUMN "points_used"   INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "orders" ADD COLUMN "points_value"  INTEGER NOT NULL DEFAULT 0;

-- SỔ CÁI — mỗi dòng một sự kiện, không sửa không xoá
CREATE TABLE "point_ledger" (
  "id"              TEXT NOT NULL,
  "customer_id"     TEXT NOT NULL,
  "type"            "PointType" NOT NULL,
  "points"          INTEGER NOT NULL,
  "order_id"        TEXT,
  "warranty_id"     TEXT,
  "ref_customer_id" TEXT,
  "note"            TEXT,
  "expires_at"      TIMESTAMP(3),
  "hold_until"      TIMESTAMP(3),
  "staff_id"        TEXT,
  "created_at"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "point_ledger_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "point_ledger_customer_id_created_at_idx" ON "point_ledger"("customer_id", "created_at");
CREATE INDEX "point_ledger_type_expires_at_idx"        ON "point_ledger"("type", "expires_at");
CREATE INDEX "point_ledger_hold_until_idx"             ON "point_ledger"("hold_until");

ALTER TABLE "point_ledger"
  ADD CONSTRAINT "point_ledger_customer_id_fkey"
  FOREIGN KEY ("customer_id") REFERENCES "customers"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
