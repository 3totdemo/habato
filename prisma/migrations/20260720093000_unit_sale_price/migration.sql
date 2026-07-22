-- GIÁ BÁN RIÊNG TỪNG MÁY
-- Máy cũ cùng model nhưng khác tình trạng thì giá bán khác nhau.
-- NULL = chưa đặt giá riêng, dùng giá chung của model (products.sale_price).
ALTER TABLE "product_units" ADD COLUMN "sale_price" INTEGER;