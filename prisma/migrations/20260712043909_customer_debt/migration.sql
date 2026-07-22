-- CreateEnum
CREATE TYPE "DebtType" AS ENUM ('CREDIT', 'INSTALLMENT', 'FINANCE');

-- AlterEnum
ALTER TYPE "CareTaskType" ADD VALUE 'DEBT_OVERDUE';

-- AlterTable
ALTER TABLE "care_tasks" ADD COLUMN     "order_id" TEXT;

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "oldest_due_at" TIMESTAMP(3),
ADD COLUMN     "overdue_debt" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "total_debt" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "debt_approved_by" TEXT,
ADD COLUMN     "debt_note" TEXT,
ADD COLUMN     "debt_type" "DebtType",
ADD COLUMN     "due_date" TIMESTAMP(3),
ADD COLUMN     "finance_company" TEXT,
ADD COLUMN     "paid_amount" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "customer_payments" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "order_id" TEXT,
    "amount" INTEGER NOT NULL,
    "method" "PaymentMethod" NOT NULL DEFAULT 'CASH',
    "staff_id" TEXT NOT NULL,
    "note" TEXT,
    "paid_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "customer_payments_code_key" ON "customer_payments"("code");

-- CreateIndex
CREATE INDEX "customer_payments_customer_id_idx" ON "customer_payments"("customer_id");

-- CreateIndex
CREATE INDEX "customer_payments_paid_at_idx" ON "customer_payments"("paid_at");

-- CreateIndex
CREATE INDEX "customers_total_debt_idx" ON "customers"("total_debt");

-- CreateIndex
CREATE INDEX "customers_overdue_debt_idx" ON "customers"("overdue_debt");

-- CreateIndex
CREATE INDEX "orders_due_date_idx" ON "orders"("due_date");

-- CreateIndex
CREATE INDEX "orders_customer_id_paid_amount_idx" ON "orders"("customer_id", "paid_amount");

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_debt_approved_by_fkey" FOREIGN KEY ("debt_approved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
