-- ══════════════════════════════════════════════════════════════════════════
-- THU CŨ — MUA MÁY CỦA KHÁCH
--
-- 🔴 Máy cũ KHÔNG phải giảm giá cho khách. Đây là shop MUA HÀNG:
--      Doanh thu bán máy mới = ĐẦY ĐỦ
--      Máy cũ                = nhập kho, giá vốn = giá thu
--    Ghi doanh thu bằng phần chênh lệch là sai hai lần.
--
-- 🔴 Máy cũ KHÔNG bán ngay. Vào kho ở PENDING_QC, kỹ thuật kiểm xong mới mở.
--    POS chỉ tìm máy IN_STOCK nên trạng thái này tự động chặn bán.
--
-- Bảng MỚI + 1 giá trị enum. KHÔNG đụng dữ liệu cũ.
-- ══════════════════════════════════════════════════════════════════════════

ALTER TYPE "UnitStatus" ADD VALUE IF NOT EXISTS 'PENDING_QC';

CREATE TYPE "TradeInType"   AS ENUM ('BUY_ONLY', 'TRADE_IN');
CREATE TYPE "TradeInStatus" AS ENUM ('PENDING_QC', 'READY', 'CANCELLED');

CREATE TABLE "trade_ins" (
  "id"                TEXT NOT NULL,
  "code"              TEXT NOT NULL,
  "type"              "TradeInType"   NOT NULL DEFAULT 'BUY_ONLY',
  "status"            "TradeInStatus" NOT NULL DEFAULT 'PENDING_QC',
  "customer_id"       TEXT NOT NULL,
  "branch_id"         TEXT NOT NULL,
  "staff_id"          TEXT NOT NULL,
  "device_name"       TEXT NOT NULL,
  "imei"              TEXT NOT NULL,
  "condition"         TEXT,
  "quoted_price"      INTEGER NOT NULL,
  "customer_id_card"  TEXT NOT NULL,
  "pay_method"        "PaymentMethod" NOT NULL DEFAULT 'CASH',
  "unit_id"           TEXT,
  "purchase_order_id" TEXT,
  "order_id"          TEXT,
  "qc_at"             TIMESTAMP(3),
  "qc_by_id"          TEXT,
  "qc_note"           TEXT,
  "repair_cost"       INTEGER NOT NULL DEFAULT 0,
  "note"              TEXT,
  "cancel_reason"     TEXT,
  "created_at"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "trade_ins_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "trade_ins_code_key"    ON "trade_ins"("code");
CREATE UNIQUE INDEX "trade_ins_unit_id_key" ON "trade_ins"("unit_id");
CREATE INDEX "trade_ins_status_created_at_idx"    ON "trade_ins"("status", "created_at");
CREATE INDEX "trade_ins_customer_id_idx"          ON "trade_ins"("customer_id");
CREATE INDEX "trade_ins_branch_id_created_at_idx" ON "trade_ins"("branch_id", "created_at");
CREATE INDEX "trade_ins_imei_idx"                 ON "trade_ins"("imei");

ALTER TABLE "trade_ins" ADD CONSTRAINT "trade_ins_customer_id_fkey"
  FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "trade_ins" ADD CONSTRAINT "trade_ins_branch_id_fkey"
  FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "trade_ins" ADD CONSTRAINT "trade_ins_staff_id_fkey"
  FOREIGN KEY ("staff_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
