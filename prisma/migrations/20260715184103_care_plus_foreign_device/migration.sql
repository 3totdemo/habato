-- CreateEnum
CREATE TYPE "WarrantyKind" AS ENUM ('REPAIR', 'WARRANTY');

-- DropForeignKey
ALTER TABLE "warranties" DROP CONSTRAINT "warranties_unit_id_fkey";

-- AlterTable
ALTER TABLE "warranties" ADD COLUMN     "branch_id" TEXT,
ADD COLUMN     "device_name" TEXT,
ADD COLUMN     "external_imei" TEXT,
ADD COLUMN     "kind" "WarrantyKind" NOT NULL DEFAULT 'REPAIR',
ALTER COLUMN "unit_id" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "warranties" ADD CONSTRAINT "warranties_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "product_units"("id") ON DELETE SET NULL ON UPDATE CASCADE;
