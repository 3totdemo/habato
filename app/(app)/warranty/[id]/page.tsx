import Link from "next/link"
import { notFound } from "next/navigation"
import { db } from "@/lib/db"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { formatIMEI, formatVND } from "@/lib/utils"
import { ArrowLeft, Wrench } from "lucide-react"
import { UpdateForm } from "./update-form"

export const dynamic = "force-dynamic"

/**
 * Chi tiết phiếu bảo hành
 * ⚠️ WarrantyStatus theo schema: ACTIVE · IN_REPAIR · DONE · REJECTED · EXPIRED
 */
const STATUS_META: any = {
  ACTIVE: { label: "Đã nhận", className: "bg-blue-100 text-blue-700" },
  IN_REPAIR: { label: "Đang sửa", className: "bg-amber-100 text-amber-700" },
  DONE: { label: "Đã xong", className: "bg-green-100 text-green-700" },
  REJECTED: { label: "Từ chối", className: "bg-red-100 text-red-700" },
  EXPIRED: { label: "Hết hạn BH", className: "bg-stone-100 text-stone-700" },
}

export default async function WarrantyDetailPage({
  params,
}: {
  params: { id: string }
}) {
  const warranty = await db.warranty.findUnique({
    where: { id: params.id },
    include: {
      unit: {
        include: {
          product: true,
          branch: { select: { name: true } },
        },
      },
      customer: true,
      staff: { select: { name: true } },
    },
  })

  if (!warranty) return notFound()

  const meta = STATUS_META[warranty.status] ?? {
    label: warranty.status,
    className: "bg-gray-100 text-gray-700",
  }

  return (
    <div className="p-6 max-w-3xl mx-auto">
      {/* Header */}
      <div className="mb-6 flex items-center gap-3">
        <Button asChild variant="ghost" size="icon">
          <Link href="/warranty">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div className="flex-1">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold font-mono">{warranty.code}</h1>
            <span
              className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${meta.className}`}
            >
              {meta.label}
            </span>
          </div>
          <p className="text-sm text-muted-foreground">
            Nhận: {warranty.receivedAt.toLocaleString("vi-VN")}
            {warranty.returnedAt && (
              <> · Trả: {warranty.returnedAt.toLocaleString("vi-VN")}</>
            )}
            {warranty.staff?.name && <> · NV: {warranty.staff.name}</>}
          </p>
        </div>
      </div>

      {/* Thông tin máy + khách */}
      <Card className="p-6 mb-4">
        <h2 className="font-semibold mb-3 flex items-center gap-2">
          <Wrench className="h-4 w-4 text-primary" /> Thông tin máy + khách
        </h2>

        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <p className="text-xs text-muted-foreground">Model</p>
            <p className="font-medium">{warranty.unit.product.name}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">IMEI</p>
            <p className="font-mono">{formatIMEI(warranty.unit.imei)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Khách</p>
            <p className="font-medium">{warranty.customer.name}</p>
            <p className="text-xs text-muted-foreground">
              {warranty.customer.phone}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Chi nhánh máy</p>
            <p className="font-medium">{warranty.unit.branch.name}</p>
            <p className="text-xs text-muted-foreground">
              Trạng thái máy: {warranty.unit.status}
            </p>
          </div>
        </div>
      </Card>

      {/* Lỗi khách báo */}
      <Card className="p-6 mb-4">
        <h2 className="font-semibold mb-2">Lỗi khách báo</h2>
        <p className="text-sm whitespace-pre-wrap">{warranty.issue}</p>
      </Card>

      {/* Chẩn đoán + Giải pháp */}
      {(warranty.diagnosis || warranty.solution || warranty.cost > 0) && (
        <Card className="p-6 mb-4 bg-secondary/30">
          {warranty.diagnosis && (
            <div className="mb-3">
              <p className="text-xs text-muted-foreground mb-1">CHẨN ĐOÁN</p>
              <p className="text-sm whitespace-pre-wrap">
                {warranty.diagnosis}
              </p>
            </div>
          )}
          {warranty.solution && (
            <div className="mb-3">
              <p className="text-xs text-muted-foreground mb-1">GIẢI PHÁP</p>
              <p className="text-sm whitespace-pre-wrap">{warranty.solution}</p>
            </div>
          )}
          {warranty.cost > 0 && (
            <div>
              <p className="text-xs text-muted-foreground mb-1">CHI PHÍ</p>
              <p className="text-lg font-bold text-primary">
                {formatVND(warranty.cost)}
              </p>
            </div>
          )}
        </Card>
      )}

      {/* Form cập nhật */}
      <Card className="p-6">
        <h2 className="font-semibold mb-3">Cập nhật xử lý</h2>
        <UpdateForm
          id={warranty.id}
          status={warranty.status}
          diagnosis={warranty.diagnosis || ""}
          solution={warranty.solution || ""}
          cost={warranty.cost}
        />
      </Card>
    </div>
  )
}