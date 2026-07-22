-- ══════════════════════════════════════════════════════════════════════════
-- SỔ ĐIỀU CHỈNH CÔNG NỢ NHÀ CUNG CẤP
--
-- Không sửa đè lên con số cũ, mà ghi từng dòng: chỉnh bao nhiêu, vì sao,
-- ai chỉnh, lúc nào. Hai bên đối chiếu lệch là lần ra được ngay.
--
--   amount > 0  →  shop NỢ THÊM
--   amount < 0  →  GIẢM NỢ
--
-- Bảng MỚI hoàn toàn, không đụng dữ liệu cũ.
-- ══════════════════════════════════════════════════════════════════════════

CREATE TABLE "supplier_adjustments" (
  "id"          TEXT NOT NULL,
  "supplier_id" TEXT NOT NULL,
  "amount"      INTEGER NOT NULL,
  "reason"      TEXT NOT NULL,
  "staff_id"    TEXT NOT NULL,
  "created_at"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "supplier_adjustments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "supplier_adjustments_supplier_id_created_at_idx"
  ON "supplier_adjustments"("supplier_id", "created_at");

ALTER TABLE "supplier_adjustments" ADD CONSTRAINT "supplier_adjustments_supplier_id_fkey"
  FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "supplier_adjustments" ADD CONSTRAINT "supplier_adjustments_staff_id_fkey"
  FOREIGN KEY ("staff_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
