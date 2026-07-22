"use client"

import { formatVND, formatIMEI } from "@/lib/utils"
import { SHOP } from "@/lib/shop-config"

/**
 * components/shared/repair-receipt-80mm.tsx
 * ─────────────────────────────────────────────────────────────
 * Biên nhận CARE+ — số hoá từ phiếu giấy của shop.
 * Máy không lên nguồn vẫn in được (IMEI để trống).
 */
interface Props {
  warranty: {
    code: string
    kind: string // REPAIR | WARRANTY
    receivedAt: Date
    returnedAt: Date | null
    issue: string
    solution: string | null
    cost: number
    deviceName: string | null
    externalImei: string | null
    unitImei: string | null
    productName: string | null
    isExternal: boolean
    // 🆕
    devicePassword: string | null
    accessories: string | null
    estimatedReturn: string | null
    estimatedCost: number | null
  }
  customer: { name: string; phone: string } | null
  branch: { name: string; address: string; phone: string }
  staff: { name: string }
}

function fmt(d: Date | null): string {
  if (!d) return "—"
  return new Date(d).toLocaleString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh", // giờ Việt Nam — máy chủ chạy UTC
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-1 text-[11px] leading-snug">
      <span className="whitespace-nowrap font-semibold">{label}</span>
      <span className="flex-1 border-b border-dotted border-black/50">{value}</span>
    </div>
  )
}

export function RepairReceipt80mm({ warranty, customer, branch, staff }: Props) {
  const device = warranty.productName ?? warranty.deviceName ?? "—"
  const imei = warranty.unitImei
    ? formatIMEI(warranty.unitImei)
    : warranty.externalImei || "—"

  return (
    <div
      className="receipt-80mm mx-auto p-2 font-mono text-xs leading-tight text-black"
      style={{ width: "72mm" }}
    >
      {/* HEADER */}
      <div className="text-center">
        <div className="text-lg font-bold tracking-wide">{SHOP.careBrand.toUpperCase()}</div>
        <div className="text-[11px] font-bold">HOTLINE: {SHOP.hotline}</div>
        <div className="mt-1 text-[10px] italic">{branch.address || "Số 41 và Số 145 Quang Trung, P.Trần Hưng Đạo, Hưng Yên"}</div>
      </div>

      <div className="my-2 border-t-2 border-black" />

      <div className="text-center">
        <div className="text-sm font-bold">BIÊN NHẬN TIẾP NHẬN</div>
        <div className="text-[10px]">Số: {warranty.code} · {fmt(warranty.receivedAt)}</div>
      </div>

      <div className="my-1 border-t border-dashed border-black" />

      {/* THÔNG TIN */}
      <div className="space-y-1">
        <Row label="Tên khách:" value={customer?.name || ""} />
        <Row label="SĐT:" value={customer?.phone || ""} />
        <Row label="Tên máy:" value={device} />
        <Row label="IMEI/Serial:" value={imei} />
        <Row label="Mật khẩu:" value={warranty.devicePassword || ""} />
      </div>

      <div className="my-1 border-t border-dashed border-black" />

      {/* TÌNH TRẠNG */}
      <div className="text-[11px]">
        <p className="font-semibold">Tình trạng lúc nhận:</p>
        <p className="whitespace-pre-wrap leading-snug">{warranty.issue}</p>
      </div>

      {warranty.solution && (
        <div className="mt-1 text-[11px]">
          <p className="font-semibold">Xử lý:</p>
          <p className="whitespace-pre-wrap leading-snug">{warranty.solution}</p>
        </div>
      )}

      <div className="my-1 border-t border-dashed border-black" />

      {/* DỰ KIẾN / TIỀN */}
      <div className="space-y-1">
        <Row label="Đồ kèm theo:" value={warranty.accessories || ""} />
        <Row label="TG dự kiến:" value={warranty.estimatedReturn || ""} />
        <Row
          label="Chi phí dự kiến:"
          value={warranty.estimatedCost ? formatVND(warranty.estimatedCost) : ""}
        />
        {warranty.cost > 0 && (
          <div className="flex gap-1 text-sm font-bold">
            <span>THỰC THU:</span>
            <span className="flex-1 text-right">{formatVND(warranty.cost)}</span>
          </div>
        )}
      </div>

      <div className="my-2 border-t-2 border-black" />

      {/* LƯU Ý */}
      <div className="text-[9px] italic leading-snug">
        Nhân viên gửi lại TOÀN BỘ đồ không liên quan của khách (SIM, ốp, thẻ nhớ...)
        để tránh thất lạc. Quý khách vui lòng giữ biên nhận này để nhận lại máy.
        Bảo hành nội dung sửa 30 ngày; không bảo hành lỗi khác / rơi vỡ / vào nước.
      </div>

      <div className="mt-3 flex justify-between text-[10px]">
        <div className="text-center">
          <div>Khách hàng</div>
          <div className="mt-6 italic">(ký, ghi rõ họ tên)</div>
        </div>
        <div className="text-center">
          <div>NV tiếp nhận</div>
          <div className="mt-6 font-semibold">{staff.name}</div>
        </div>
      </div>

      <div className="mt-2 text-center text-[10px] font-semibold">
        Cảm ơn quý khách — {SHOP.domain}
      </div>
    </div>
  )
}