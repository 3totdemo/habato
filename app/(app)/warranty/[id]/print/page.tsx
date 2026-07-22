import { db } from "@/lib/db"
import { notFound } from "next/navigation"
import { RepairReceipt80mm } from "@/components/shared/repair-receipt-80mm"
import { PrintButton } from "./print-button"
import { SHOP } from "@/lib/shop-config"

/**
 * app/(app)/warranty/[id]/print/page.tsx  (FILE MỚI)
 * ─────────────────────────────────────────────────────────────
 * Trang IN biên nhận sửa chữa / bảo hành cho phiếu Care+.
 * Máy shop → lấy chi nhánh qua unit.branch; máy lạ → qua warranty.branchId.
 */
export default async function PrintWarrantyPage({
  params,
}: {
  params: { id: string }
}) {
  const w = await db.warranty.findUnique({
    where: { id: params.id },
    include: {
      unit: {
        include: {
          product: { select: { name: true } },
          branch: true,
        },
      },
      customer: true,
      staff: true,
    },
  })
  if (!w) return notFound()

  // Chi nhánh: máy shop có unit.branch; máy lạ dùng branchId của phiếu → query riêng
  let branch = w.unit?.branch ?? null
  if (!branch && w.branchId) {
    branch = await db.branch.findUnique({ where: { id: w.branchId } })
  }

  return (
    <div className="min-h-screen bg-secondary/30 p-4">
      <div className="mx-auto max-w-md">
        <div className="no-print mb-4 flex gap-2">
          <PrintButton />
          <a
            href={`/warranty/${w.id}`}
            className="rounded border px-4 py-2 text-sm"
          >
            Quay lại phiếu
          </a>
        </div>
        <div className="bg-white shadow-lg">
          <RepairReceipt80mm
            warranty={{
              code: w.code,
              kind: w.kind,
              receivedAt: w.receivedAt,
              returnedAt: w.returnedAt,
              issue: w.issue,
              solution: w.solution,
              cost: w.cost,
              deviceName: w.deviceName,
              externalImei: w.externalImei,
              unitImei: w.unit?.imei ?? null,
              productName: w.unit?.product.name ?? null,
              isExternal: !w.unitId,
              devicePassword: w.devicePassword,
              accessories: w.accessories,
              estimatedReturn: w.estimatedReturn,
              estimatedCost: w.estimatedCost,
            }}
            customer={
              w.customer
                ? { name: w.customer.name ?? "Khách lẻ", phone: w.customer.phone }
                : null
            }
            branch={{
              name: branch?.name ?? SHOP.name.toUpperCase(),
              address: branch?.address ?? "",
              phone: branch?.phone ?? "",
            }}
            staff={w.staff ? { name: w.staff.name } : { name: "—" }}
          />
        </div>
      </div>
    </div>
  )
}