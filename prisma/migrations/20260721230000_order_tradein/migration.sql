-- GIÁ TRỊ MÁY CŨ TRỪ VÀO ĐƠN
-- total vẫn là giá đầy đủ của máy mới (doanh thu thật).
-- Cột này để báo cáo DÒNG TIỀN biết mà trừ ra — phần đó không có tiền vào két.
ALTER TABLE "orders" ADD COLUMN "trade_in_value" INTEGER NOT NULL DEFAULT 0;
