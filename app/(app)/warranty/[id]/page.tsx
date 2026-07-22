import Link from "next/link"
import { notFound } from "next/navigation"
import { db } from "@/lib/db"
import { auth } from "@/auth"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { formatIMEI, formatVND, formatDateTime } from "@/lib/utils"
import { ArrowLeft, Wrench, Receipt, Printer } from "lucide-react"
import { UpdateForm } from "./update-form"
import { WarrantyPartsSection } from "@/components/shared/warranty-parts-section"
import { getStockParts } from "@/actions/warranty-parts"

export const dynamic = "force-dynamic"

/**
 * Chi tiết phiếu 3 Tốt Care+ (bảo hành / sửa chữa)
 * ⚠️ WarrantyStatus: ACTIVE · IN_REPAIR · DONE · REJECTED · EXPIRED
 * 🆕 unit có thể null (máy khách mua nơi khác) → mọi chỗ dùng unit đều phải guard.
 *
 * 💰 Lãi sửa = cost (tiền sửa thu khách) − partsCost (tiền linh kiện).
 *    Linh kiện + Lãi sửa CHỈ hiện với OWNER (bảo mật giá vốn — Blueprint §3).
 */
/* Lấy từ nguồn duy nhất — xem lib/warranty-status.ts */
import { WARRANTY_STATUSES } from "@/lib/warranty-status"
import { CollectPaymentForm } from "./collect-payment-form"
import { RepairMetaForm } from "./repair-meta-form"
import { VoidWarrantyButton } from "./void-warranty-button"

const STATUS_META: any = Object.fromEntries(
  WARRANTY_STATUSES.map((s) => [s.key, { label: s.label, className: s.cls }])
)

// 🆕 Nhãn loại phiếu
const KIND_META: any = {
  REPAIR: { label: "Sửa chữa", className: "bg-orange-100 text-orange-700" },
  WARRANTY: { label: "Bảo hành", className: "bg-teal-100 text-teal-700" },
}

export default async function WarrantyDetailPage({
  params,
}: {
  params: { id: string }
}) {
  const session = await auth()
  const isOwner = (session?.user as any)?.role === "OWNER"
  // 🆕 Huỷ phiếu = xoá hẳn dữ liệu, nên chặt hơn tiếp nhận máy một bậc
  const canVoid = ["OWNER", "ADMIN", "MANAGER"].includes(
    ((session?.user as any)?.role as string) ?? ""
  )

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
      order: { select: { id: true, code: true } },
      parts: { orderBy: { createdAt: "asc" } },
    },
  })

  if (!warranty) return notFound()

  // 🆕 Linh kiện: danh sách trong kho (không IMEI, còn tồn tại CN của phiếu)
  const partsBranchId = warranty.branchId ?? warranty.unit?.branchId ?? ""
  const stockParts = partsBranchId ? await getStockParts(partsBranchId) : []

  const meta = STATUS_META[warranty.status] ?? {
    label: warranty.status,
    className: "bg-gray-100 text-gray-700",
  }
  const kindMeta = KIND_META[warranty.kind] ?? {
    label: warranty.kind,
    className: "bg-stone-100 text-stone-700",
  }
  const isExternal = !warranty.unit // 🆕 máy khách mang tới

  // 💰 Lãi sửa = tiền sửa − linh kiện (có thể âm nếu BH free tốn linh kiện)
  const laiSua = (warranty.cost ?? 0) - (warranty.partsCost ?? 0)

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
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold font-mono">{warranty.code}</h1>
            <span
              className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${kindMeta.className}`}
            >
              {kindMeta.label}
            </span>
            <span
              className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${meta.className}`}
            >
              {meta.label}
            </span>
            {isExternal && (
              <span className="inline-flex items-center rounded-full bg-purple-100 px-3 py-1 text-xs font-semibold text-purple-700">
                Máy khách mang tới
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            Nhận: {formatDateTime(warranty.receivedAt)}
            {warranty.returnedAt && (
              <> · Trả: {formatDateTime(warranty.returnedAt)}</>
            )}
            {warranty.staff?.name && <> · NV: {warranty.staff.name}</>}
          </p>
          {warranty.order && (
            <Button asChild variant="outline" className="mt-2">
              <Link href={`/orders/${warranty.order.id}`}>
                <Receipt className="mr-1 h-4 w-4" /> Đơn gốc {warranty.order.code}
              </Link>
            </Button>
          )}
        </div>
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        <Button asChild variant="outline">
          <Link href={`/warranty/${warranty.id}/print`}>
            <Printer className="mr-1 h-4 w-4" /> In biên nhận
          </Link>
        </Button>

        {/* 🆕 Đã thu tiền rồi → cho in lại hoá đơn */}
        {(warranty as any).paidOrderId && (
          <Button asChild>
            <Link href={`/warranty/${warranty.id}/invoice`}>
              <Printer className="mr-1 h-4 w-4" /> In hoá đơn
            </Link>
          </Button>
        )}
      </div>

      {/* 🆕 PHÂN LOẠI & NƠI SỬA — sửa được vì thợ hay đổi giữa chừng */}
      <RepairMetaForm
        warrantyId={warranty.id}
        repairType={(warranty as any).repairType ?? null}
        repairPlace={(warranty as any).repairPlace ?? null}
      />

      {/* ═══ 🆕 TRẢ MÁY & THU TIỀN ═══
          Chỉ hiện khi phiếu CHƯA thu tiền. Lấy sẵn mọi thông tin từ phiếu —
          nhân viên quầy không phải nhập lại gì. */}
      {!(warranty as any).paidOrderId && (
        <div className="mb-4">
          <CollectPaymentForm
            warrantyId={warranty.id}
            defaultCost={warranty.cost ?? 0}
            customerName={warranty.customer?.name ?? "khách"}
            deviceLabel={
              warranty.unit?.product.name ??
              warranty.deviceName ??
              "máy khách mang tới"
            }
          />
        </div>
      )}

      {/* 🆕 Đã thu tiền — hiện bằng chứng, khỏi thu nhầm lần hai */}
      {(warranty as any).paidOrderId && (
        <Card className="mb-4 border-emerald-300 bg-emerald-50 p-4">
          <p className="text-sm font-semibold text-emerald-900">
            ✅ Đã thu tiền và xuất hoá đơn
          </p>
          {(warranty as any).postWarranty && (
            <p className="mt-1 text-sm text-emerald-800">
              Bảo hành sau sửa:{" "}
              <b>{(warranty as any).postWarranty}</b>
            </p>
          )}
        </Card>
      )}
      
      {/* Thông tin máy + khách */}
      <Card className="p-6 mb-4">
        <h2 className="font-semibold mb-3 flex items-center gap-2">
          <Wrench className="h-4 w-4 text-primary" /> Thông tin máy + khách
        </h2>

        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <p className="text-xs text-muted-foreground">Model</p>
            <p className="font-medium">
              {warranty.unit?.product.name ??
                warranty.deviceName ??
                "Máy khách mang tới"}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">IMEI / Serial</p>
            <p className="font-mono">
              {warranty.unit?.imei
                ? formatIMEI(warranty.unit.imei)
                : warranty.externalImei || "—"}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Khách</p>
            <p className="font-medium">{warranty.customer.name}</p>
            <p className="text-xs text-muted-foreground">
              {warranty.customer.phone}
            </p>
          </div>
          <div>
            {/* 🆕 Máy lạ không có unit/kho → hiện nguồn máy thay cho chi nhánh */}
            <p className="text-xs text-muted-foreground">
              {isExternal ? "Nguồn máy" : "Chi nhánh máy"}
            </p>
            {isExternal ? (
              <>
                <p className="font-medium">Máy khách mang tới</p>
                <p className="text-xs text-muted-foreground">
                  Không thuộc kho shop (mua nơi khác)
                </p>
              </>
            ) : (
              <>
                <p className="font-medium">{warranty.unit!.branch.name}</p>
                <p className="text-xs text-muted-foreground">
                  Trạng thái máy: {warranty.unit!.status}
                </p>
              </>
            )}
          </div>
        </div>
      </Card>


      {/* 🆕 Thông tin tiếp nhận: mật khẩu · đồ kèm · dự kiến */}
      {(warranty.devicePassword ||
        warranty.accessories ||
        warranty.estimatedReturn ||
        warranty.estimatedCost) && (
        <Card className="p-6 mb-4">
          <h2 className="font-semibold mb-2">Thông tin tiếp nhận</h2>
          <div className="grid gap-2 text-sm md:grid-cols-2">
            {warranty.devicePassword && (
              <div>
                <span className="text-muted-foreground">Mật khẩu / mã mở khoá: </span>
                <span className="font-medium">{warranty.devicePassword}</span>
              </div>
            )}
            {warranty.accessories && (
              <div>
                <span className="text-muted-foreground">Đồ kèm theo: </span>
                <span className="font-medium">{warranty.accessories}</span>
              </div>
            )}
            {warranty.estimatedReturn && (
              <div>
                <span className="text-muted-foreground">Thời gian dự kiến: </span>
                <span className="font-medium">{warranty.estimatedReturn}</span>
              </div>
            )}
            {warranty.estimatedCost ? (
              <div>
                <span className="text-muted-foreground">Chi phí dự kiến: </span>
                <span className="font-medium">{formatVND(warranty.estimatedCost)}</span>
              </div>
            ) : null}
          </div>
        </Card>
      )}

      {/* Lỗi khách báo */}
      <Card className="p-6 mb-4">
        <h2 className="font-semibold mb-2">Lỗi khách báo</h2>
        <p className="text-sm whitespace-pre-wrap">{warranty.issue}</p>
      </Card>

      {/* Chẩn đoán + Giải pháp + Tiền sửa / Linh kiện / Lãi sửa */}
      {(warranty.diagnosis ||
        warranty.solution ||
        warranty.cost > 0 ||
        warranty.partsCost > 0) && (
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

          {/* 💰 Bảng tiền: mọi người thấy Tiền sửa; Linh kiện + Lãi sửa chỉ OWNER */}
          {(warranty.cost > 0 || warranty.partsCost > 0) && (
            <div className="mt-1 grid gap-3 rounded-md border bg-background p-3 sm:grid-cols-3">
              <div>
                <p className="text-xs text-muted-foreground mb-1">
                  TIỀN SỬA THU KHÁCH
                </p>
                <p className="text-lg font-bold">{formatVND(warranty.cost)}</p>
              </div>

              {isOwner && (
                <>
                  <div>
                    <p className="text-xs text-muted-foreground mb-1">
                      TIỀN LINH KIỆN
                    </p>
                    <p className="text-lg font-bold">
                      {formatVND(warranty.partsCost)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground mb-1">LÃI SỬA</p>
                    <p
                      className={`text-lg font-bold ${
                        laiSua < 0 ? "text-red-600" : "text-primary"
                      }`}
                    >
                      {formatVND(laiSua)}
                    </p>
                  </div>
                </>
              )}
            </div>
          )}
        </Card>
      )}

      {/* 🆕 Linh kiện đã dùng (trừ kho + tự cộng partsCost) */}
      <WarrantyPartsSection
        warrantyId={warranty.id}
        parts={warranty.parts}
        stockParts={stockParts}
        canEdit={!warranty.returnedAt}
      />

      {/* Form cập nhật */}
      <Card className="p-4 md:p-6">
        <h2 className="font-semibold mb-3">Cập nhật xử lý</h2>
        <UpdateForm
          id={warranty.id}
          status={warranty.status}
          diagnosis={warranty.diagnosis || ""}
          solution={warranty.solution || ""}
          cost={warranty.cost}
          partsCost={warranty.partsCost}
        />
      </Card>

      {/* 🆕 HUỶ PHIẾU NHẬP NHẦM — cố ý để cuối trang, mở bằng 2 bước.
          Đây là thao tác xoá hẳn dữ liệu, làm cho khó bấm nhầm là có chủ đích. */}
      {canVoid && (
        <VoidWarrantyButton
          id={warranty.id}
          code={warranty.code}
          hasPaid={!!(warranty as any).paidOrderId}
          partCount={warranty.parts?.length ?? 0}
        />
      )}
    </div>
  )
}