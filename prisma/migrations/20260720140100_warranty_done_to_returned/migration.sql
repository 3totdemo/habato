-- CHUYỂN DỮ LIỆU CŨ: "DONE" ngày xưa nghĩa là ĐÃ TRẢ MÁY.
-- Từ nay DONE nghĩa là "sửa xong, máy còn ở shop chờ khách lấy".
-- Phiếu cũ nào đã có mốc trả máy (returned_at) thì đúng ra là ĐÃ TRẢ.
--
-- Không đụng tới phiếu DONE mà chưa có returned_at (nếu có) — để nguyên,
-- vì đó đúng là "xong nhưng chưa trả".
UPDATE "warranties"
SET status = 'RETURNED'
WHERE status = 'DONE' AND returned_at IS NOT NULL;
