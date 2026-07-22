-- ══════════════════════════════════════════════════════════════════════════
-- THU HỘ TIỀN TRẢ GÓP CHO CÔNG TY TÀI CHÍNH
--
-- 🔴 Tiền này KHÔNG phải doanh thu — shop chỉ cầm hộ rồi nộp đi.
--    Nhưng nó NẰM TRONG KÉT, nên phải có trong đối soát cuối ngày.
--
-- 🔴 Rủi ro chính: THU RỒI KHÔNG NỘP. Bảng này tách 2 chặng rõ ràng
--    (collected_at / remitted_at) để luôn biết đang giữ hộ bao nhiêu,
--    và giữ đã bao nhiêu ngày.
--
-- Bảng MỚI hoàn toàn, không đụng dữ liệu cũ.
-- ══════════════════════════════════════════════════════════════════════════

CREATE TYPE "BillCollectionStatus" AS ENUM ('HOLDING', 'REMITTED', 'CANCELLED');

CREATE TABLE "bill_collections" (
  "id"              TEXT NOT NULL,
  "code"            TEXT NOT NULL,
  "status"          "BillCollectionStatus" NOT NULL DEFAULT 'HOLDING',
  "customer_id"     TEXT NOT NULL,
  "order_id"        TEXT,
  "finance_company" TEXT NOT NULL,
  "contract_number" TEXT,
  "amount"          INTEGER NOT NULL,
  "method"          "PaymentMethod" NOT NULL DEFAULT 'CASH',
  "branch_id"       TEXT NOT NULL,
  "staff_id"        TEXT NOT NULL,
  "collected_at"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "remitted_at"     TIMESTAMP(3),
  "remitted_by_id"  TEXT,
  "remit_method"    "PaymentMethod",
  "remit_ref"       TEXT,
  "note"            TEXT,
  "cancel_reason"   TEXT,
  CONSTRAINT "bill_collections_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "bill_collections_code_key" ON "bill_collections"("code");
CREATE INDEX "bill_collections_status_collected_at_idx" ON "bill_collections"("status", "collected_at");
CREATE INDEX "bill_collections_customer_id_idx" ON "bill_collections"("customer_id");
CREATE INDEX "bill_collections_branch_id_collected_at_idx" ON "bill_collections"("branch_id", "collected_at");

ALTER TABLE "bill_collections" ADD CONSTRAINT "bill_collections_customer_id_fkey"
  FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "bill_collections" ADD CONSTRAINT "bill_collections_order_id_fkey"
  FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "bill_collections" ADD CONSTRAINT "bill_collections_branch_id_fkey"
  FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "bill_collections" ADD CONSTRAINT "bill_collections_staff_id_fkey"
  FOREIGN KEY ("staff_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
