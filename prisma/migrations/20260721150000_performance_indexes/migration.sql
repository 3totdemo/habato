-- ══════════════════════════════════════════════════════════════════════════
-- CHỈ MỤC HIỆU NĂNG — 13 cột khoá ngoại đang thiếu
--
-- VÌ SAO CẦN:
--   PostgreSQL KHÔNG tự tạo chỉ mục cho cột khoá ngoại (khác MySQL). Không có
--   chỉ mục thì mỗi lần mở một hoá đơn, database phải QUÉT TOÀN BỘ bảng
--   order_items để tìm các dòng thuộc đơn đó.
--
--   Hiện shop mới có ~100 đơn nên chưa thấy chậm. Nhưng bảng chỉ có tăng:
--   1.000 đơn → mỗi lần mở hoá đơn quét vài nghìn dòng;
--   10.000 đơn → app bắt đầu ì, và không ai biết vì sao.
--
--   Thêm chỉ mục là thao tác AN TOÀN TUYỆT ĐỐI: không đổi một dòng dữ liệu
--   nào, chỉ dựng thêm "mục lục" để database tra cho nhanh.
--
--   Dùng IF NOT EXISTS để chạy lại nhiều lần cũng không lỗi.
-- ══════════════════════════════════════════════════════════════════════════

-- Mở chi tiết đơn — chạy MỖI LẦN xem hoá đơn
CREATE INDEX IF NOT EXISTS "order_items_order_id_idx" ON "order_items"("order_id");

-- Báo cáo Top model bán chạy
CREATE INDEX IF NOT EXISTS "order_items_product_id_idx" ON "order_items"("product_id");

-- Tra máy này đã bán ở đơn nào
CREATE INDEX IF NOT EXISTS "order_items_unit_id_idx" ON "order_items"("unit_id");

-- Đếm tồn từng model — trang Kho và Hàng hoá
CREATE INDEX IF NOT EXISTS "product_units_product_id_idx" ON "product_units"("product_id");

-- Mở chi tiết phiếu nhập
CREATE INDEX IF NOT EXISTS "product_units_purchase_order_id_idx" ON "product_units"("purchase_order_id");

-- Lịch sử biến động kho theo sản phẩm
CREATE INDEX IF NOT EXISTS "stock_movements_product_id_idx" ON "stock_movements"("product_id");

-- Lịch sử kho theo chi nhánh
CREATE INDEX IF NOT EXISTS "stock_movements_branch_id_idx" ON "stock_movements"("branch_id");

-- Hồ sơ khách 360 — lịch sử sửa chữa
CREATE INDEX IF NOT EXISTS "warranties_customer_id_idx" ON "warranties"("customer_id");

-- Máy này từng sửa gì
CREATE INDEX IF NOT EXISTS "warranties_unit_id_idx" ON "warranties"("unit_id");

-- Đơn này có phiếu bảo hành nào
CREATE INDEX IF NOT EXISTS "warranties_order_id_idx" ON "warranties"("order_id");

-- Đã thu bao nhiêu cho đơn này
CREATE INDEX IF NOT EXISTS "customer_payments_order_id_idx" ON "customer_payments"("order_id");

-- Mở chi tiết phiếu nhập
CREATE INDEX IF NOT EXISTS "purchase_items_purchase_order_id_idx" ON "purchase_items"("purchase_order_id");

-- Lịch sử giá nhập của sản phẩm
CREATE INDEX IF NOT EXISTS "purchase_items_product_id_idx" ON "purchase_items"("product_id");
