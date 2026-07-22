-- AlterEnum
ALTER TYPE "UnitStatus" ADD VALUE 'LOST';

-- DropIndex
DROP INDEX "reservations_product_id_idx";

-- DropIndex
DROP INDEX "reservations_staff_id_idx";

-- AlterTable
ALTER TABLE "stocktake_items" ADD COLUMN     "resolved_action" TEXT,
ADD COLUMN     "resolved_at" TIMESTAMP(3),
ADD COLUMN     "resolved_by_id" TEXT,
ADD COLUMN     "resolved_note" TEXT;

-- AlterTable
ALTER TABLE "warranties" ADD COLUMN     "accessories" TEXT,
ADD COLUMN     "device_password" TEXT,
ADD COLUMN     "estimated_cost" INTEGER,
ADD COLUMN     "estimated_return" TEXT,
ADD COLUMN     "parts_cost" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "warranty_parts" (
    "id" TEXT NOT NULL,
    "warranty_id" TEXT NOT NULL,
    "product_id" TEXT,
    "name" TEXT NOT NULL,
    "qty" INTEGER NOT NULL DEFAULT 1,
    "cost_price" INTEGER NOT NULL DEFAULT 0,
    "branch_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warranty_parts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "warranty_parts_warranty_id_idx" ON "warranty_parts"("warranty_id");

-- AddForeignKey
ALTER TABLE "warranty_parts" ADD CONSTRAINT "warranty_parts_warranty_id_fkey" FOREIGN KEY ("warranty_id") REFERENCES "warranties"("id") ON DELETE CASCADE ON UPDATE CASCADE;
