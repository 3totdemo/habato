-- GIÁ BÁO KHÁCH DẠNG CHỮ
--
-- Lúc khách nhắn hỏi, nhiều khi chưa tìm được máy nên chưa chốt được giá.
-- Ép nhập số là nhân viên gõ đại, rồi khách nhớ đúng con số đó quay lại đòi.
-- Cột này cho ghi đúng lời đã nói: "hơn 8 triệu", "khoảng 8-9tr chờ báo lại".
--
-- quoted_price (số) vẫn giữ nguyên — dùng khi đã chốt được giá chính xác.
ALTER TABLE "reservations" ADD COLUMN "quoted_note" TEXT;
