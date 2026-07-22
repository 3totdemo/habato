-- ══════════════════════════════════════════════════════════════════════════
-- SỬA LỖI: TRANG ĐƠN ĐẶT BÁO "Application error"
--
-- NGUYÊN NHÂN: bảng reservations đã có sẵn các cột staff_id, branch_id,
-- product_id, unit_id nhưng CHƯA có ràng buộc khoá ngoại, và schema Prisma
-- cũng chưa khai quan hệ. Code gọi include:{staff,branch,product} → Prisma
-- ném lỗi "Unknown field" ngay khi mở trang.
--
-- Migration này chỉ THÊM RÀNG BUỘC, không đổi dữ liệu.
-- Dùng DO $$ ... $$ để chạy lại nhiều lần cũng không lỗi.
-- ══════════════════════════════════════════════════════════════════════════

DO $$ BEGIN
  ALTER TABLE "reservations"
    ADD CONSTRAINT "reservations_staff_id_fkey"
    FOREIGN KEY ("staff_id") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "reservations"
    ADD CONSTRAINT "reservations_branch_id_fkey"
    FOREIGN KEY ("branch_id") REFERENCES "branches"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "reservations"
    ADD CONSTRAINT "reservations_product_id_fkey"
    FOREIGN KEY ("product_id") REFERENCES "products"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "reservations"
    ADD CONSTRAINT "reservations_unit_id_fkey"
    FOREIGN KEY ("unit_id") REFERENCES "product_units"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS "reservations_staff_id_idx"   ON "reservations"("staff_id");
CREATE INDEX IF NOT EXISTS "reservations_product_id_idx" ON "reservations"("product_id");
