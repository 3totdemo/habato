import { db } from "@/lib/db"
import { notFound } from "next/navigation"
import { Receipt80mm } from "@/components/shared/receipt-80mm"
import { PrintButton } from "./print-button"
export default async function PrintOrderPage({
params
}: { params: { id: string } }) {
const order = await db.order.findUnique({
where: { id: params.id },
include: {
items: { include: { product: true, unit: true } },
customer: true,
branch: true,
staff: true,
}
})
if (!order) return notFound()
return (
<div className="min-h-screen bg-secondary/30 p-4">
<div className="mx-auto max-w-md">
<div className="no-print mb-4 flex gap-2">
<PrintButton />
<a href="/pos" className="rounded border px-4 py-2 text-sm">Quay lại POS</a>
</div>
<div className="bg-white shadow-lg">
<Receipt80mm
order={{
  ...order,
  // 🆕 Số dư điểm SAU giao dịch — thứ khách cầm về nhà
  pointsBalance: (order.customer as any)?.points ?? 0,
} as any}
items={order.items.map(i => ({
productName: i.product.name,
imei: i.unit?.imei || null,
qty: i.qty,
price: i.price,
warrantyMonths: i.warrantyMonths,
}))}
customer={
          order.customer
            ? {
                name: order.customer.name ?? "Khách lẻ",
                phone: order.customer.phone,
                address: order.customer.address ?? undefined,
              }
            : null
        }
branch={{
...order.branch,
address: order.branch.address || "",
phone: order.branch.phone || "",

}}
staff={order.staff ? { name: order.staff.name } : { name: "—" }}
/>
</div>
</div>
</div>
)
}