/*
  Warnings:

  - You are about to drop the column `quality_grade` on the `product_units` table. All the data in the column will be lost.

*/
-- CreateEnum
CREATE TYPE "InvoiceKind" AS ENUM ('NEW_SALE', 'REPAIR', 'WARRANTY');

-- CreateEnum
CREATE TYPE "IdType" AS ENUM ('IMEI', 'SERIAL');

-- AlterEnum
ALTER TYPE "UnitStatus" ADD VALUE 'RETURNED_TO_SUPPLIER';

-- AlterTable
ALTER TABLE "care_tasks" ADD COLUMN     "invoice_kind" "InvoiceKind";

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "invoice_kind" "InvoiceKind" NOT NULL DEFAULT 'NEW_SALE';

-- AlterTable
ALTER TABLE "product_units" DROP COLUMN "quality_grade",
ADD COLUMN     "condition" TEXT,
ADD COLUMN     "note" TEXT;

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "id_type" "IdType" NOT NULL DEFAULT 'IMEI';

-- DropEnum
DROP TYPE "QualityGrade";
