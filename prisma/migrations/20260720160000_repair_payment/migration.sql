-- THU TIỀN KHI TRẢ MÁY
-- post_warranty : bảo hành sau sửa, TỰ NHẬP (mỗi linh kiện một mức, không quy
--                 về số tháng được nên để dạng chữ).
-- paid_order_id : nối phiếu Care+ với hoá đơn thu tiền. Có giá trị = đã thu.
--                 UNIQUE để một hoá đơn không bị gán cho hai phiếu.
ALTER TABLE "warranties" ADD COLUMN "post_warranty"  TEXT;
ALTER TABLE "warranties" ADD COLUMN "paid_order_id"  TEXT;

CREATE UNIQUE INDEX "warranties_paid_order_id_key" ON "warranties"("paid_order_id");
