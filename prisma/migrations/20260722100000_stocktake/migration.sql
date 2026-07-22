-- ══════════════════════════════════════════════════════════════════════════
-- KIỂM KHO QUÉT IMEI
--
-- 🔴 PHIẾU KIỂM CHỈ BÁO CÁO, KHÔNG TỰ SỬA KHO.
--    Quét sót một máy mà hệ thống tự trừ là mất máy thật khỏi dữ liệu.
--    Phiếu chỉ liệt kê chênh lệch; chủ shop xem rồi quyết từng máy.
--
-- Bảng MỚI hoàn toàn + 2 enum mới. KHÔNG đụng một dòng dữ liệu cũ nào.
-- ══════════════════════════════════════════════════════════════════════════

CREATE TYPE "StocktakeStatus" AS ENUM ('OPEN', 'COMPLETED', 'CANCELLED');
CREATE TYPE "StocktakeResult" AS ENUM ('FOUND', 'MISSING', 'EXTRA');

CREATE TABLE "stocktakes" (
  "id"             TEXT NOT NULL,
  "code"           TEXT NOT NULL,
  "branch_id"      TEXT NOT NULL,
  "staff_id"       TEXT NOT NULL,
  "status"         "StocktakeStatus" NOT NULL DEFAULT 'OPEN',
  "expected_count" INTEGER NOT NULL DEFAULT 0,
  "started_at"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completed_at"   TIMESTAMP(3),
  "note"           TEXT,
  CONSTRAINT "stocktakes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "stocktakes_code_key" ON "stocktakes"("code");
CREATE INDEX "stocktakes_branch_id_started_at_idx" ON "stocktakes"("branch_id", "started_at");
CREATE INDEX "stocktakes_status_idx" ON "stocktakes"("status");

CREATE TABLE "stocktake_items" (
  "id"           TEXT NOT NULL,
  "stocktake_id" TEXT NOT NULL,
  "unit_id"      TEXT,
  "imei"         TEXT NOT NULL,
  "result"       "StocktakeResult" NOT NULL,
  "device_name"  TEXT,
  "cost_price"   INTEGER NOT NULL DEFAULT 0,
  "scanned_at"   TIMESTAMP(3),
  "note"         TEXT,
  CONSTRAINT "stocktake_items_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "stocktake_items_stocktake_id_imei_key" ON "stocktake_items"("stocktake_id", "imei");
CREATE INDEX "stocktake_items_stocktake_id_result_idx" ON "stocktake_items"("stocktake_id", "result");

ALTER TABLE "stocktakes" ADD CONSTRAINT "stocktakes_branch_id_fkey"
  FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stocktakes" ADD CONSTRAINT "stocktakes_staff_id_fkey"
  FOREIGN KEY ("staff_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stocktake_items" ADD CONSTRAINT "stocktake_items_stocktake_id_fkey"
  FOREIGN KEY ("stocktake_id") REFERENCES "stocktakes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "stocktake_items" ADD CONSTRAINT "stocktake_items_unit_id_fkey"
  FOREIGN KEY ("unit_id") REFERENCES "product_units"("id") ON DELETE SET NULL ON UPDATE CASCADE;
