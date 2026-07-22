-- TIỀN TRẢ LẠI KHÁCH KHI MÁY CŨ ĐẮT HƠN ĐƠN HÀNG
--
-- Khách đưa máy cũ 11,3tr nhưng chỉ mua 2,48tr → shop phải trả lại 8,82tr.
-- Trước đây phần dư bị cắt mất, tiền của khách biến mất khỏi hệ thống.
-- Đây là TIỀN RA KHỎI KÉT, phải có trong đối soát cuối ngày.
ALTER TABLE "trade_ins" ADD COLUMN "cash_back" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "trade_ins" ADD COLUMN "cash_back_method" "PaymentMethod";
