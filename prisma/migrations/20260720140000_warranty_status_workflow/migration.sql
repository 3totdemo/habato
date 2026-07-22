-- 5 TRẠNG THÁI MỚI CHO PHIẾU CARE+
-- Bám đúng quy trình thật của shop:
--   Nhận → Đang sửa → Chuyển đi sửa → Đã gọi cho KH → Đã xong → Đã trả
-- ⚠️ Postgres KHÔNG cho dùng giá trị enum vừa thêm trong CÙNG một giao dịch.
--    Vì vậy phần chuyển dữ liệu cũ nằm ở migration RIÊNG ngay sau file này.
ALTER TYPE "WarrantyStatus" ADD VALUE IF NOT EXISTS 'TRANSFERRED';
ALTER TYPE "WarrantyStatus" ADD VALUE IF NOT EXISTS 'CALLED';
ALTER TYPE "WarrantyStatus" ADD VALUE IF NOT EXISTS 'RETURNED';
ALTER TYPE "WarrantyStatus" ADD VALUE IF NOT EXISTS 'DECLINED';
ALTER TYPE "WarrantyStatus" ADD VALUE IF NOT EXISTS 'EXCHANGED';
