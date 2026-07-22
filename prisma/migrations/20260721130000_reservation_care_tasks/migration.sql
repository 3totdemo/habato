-- 4 LOẠI VIỆC CSKH CHO ĐƠN ĐẶT TRƯỚC
-- Bám sát khách từ lúc nhắn tin hỏi tới lúc cầm máy về, do hệ thống tự đẩy
-- việc ra mỗi sáng — không phụ thuộc trí nhớ nhân viên.
ALTER TYPE "CareTaskType" ADD VALUE IF NOT EXISTS 'RES_NO_DEPOSIT';
ALTER TYPE "CareTaskType" ADD VALUE IF NOT EXISTS 'RES_PROGRESS';
ALTER TYPE "CareTaskType" ADD VALUE IF NOT EXISTS 'RES_READY';
ALTER TYPE "CareTaskType" ADD VALUE IF NOT EXISTS 'RES_EXPIRING';
