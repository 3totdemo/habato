-- PHÂN LOẠI PHIẾU SỬA + NƠI SỬA (thợ nhận máy)
-- Để dạng chữ, không dùng enum: danh sách nhóm việc và tên thợ thay đổi
-- liên tục, dùng enum thì mỗi lần thêm một thợ lại phải chạy migration.
ALTER TABLE "warranties" ADD COLUMN "repair_type"  TEXT;
ALTER TABLE "warranties" ADD COLUMN "repair_place" TEXT;

CREATE INDEX "warranties_repair_type_idx"  ON "warranties"("repair_type");
CREATE INDEX "warranties_repair_place_idx" ON "warranties"("repair_place");
