-- LOẠI VIỆC CSKH MỚI: nhắc khách có điểm sắp hết hạn.
-- Đây là cớ gọi điện tự nhiên nhất — không mang mùi bán hàng, mà khách
-- vẫn có lý do ghé shop.
ALTER TYPE "CareTaskType" ADD VALUE IF NOT EXISTS 'POINTS_EXPIRING';
