-- TIỀN CỌC DÙNG ĐỂ TRẢ CHO ĐƠN
-- total vẫn là giá trị đầy đủ của hàng (doanh thu thật).
-- Cột này chỉ để BÁO CÁO DÒNG TIỀN biết mà TRỪ RA — vì tiền cọc đã vào két
-- từ hôm khách cọc, đếm lại lần nữa là nhân đôi.
ALTER TABLE "orders" ADD COLUMN "deposit_applied" INTEGER NOT NULL DEFAULT 0;
