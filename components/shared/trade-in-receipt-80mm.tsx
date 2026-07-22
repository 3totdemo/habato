"use client"

import { formatVND } from "@/lib/utils"
import { SHOP } from "@/lib/shop-config"

/**
 * PHIẾU THU MÁY CŨ 80mm — có Ô KÝ CỦA KHÁCH
 *
 * Đây là chứng từ chống hai rủi ro cùng lúc:
 *   • Nguồn gốc máy — có CCCD và cam kết của người bán
 *   • Nhân viên ăn chênh — khách ký xác nhận đúng số tiền đã nhận
 */
const METHOD_VI: Record<string, string> = {
  CASH: "Tiền mặt",
  TRANSFER: "Chuyển khoản",
  CARD: "Quẹt thẻ",
  MIXED: "Hỗn hợp",
}

function fmt(d: Date) {
  return new Date(d).toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  })
}

function Row({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null
  return (
    <div className="flex gap-2 leading-snug">
      <span className="shrink-0 text-[10px] uppercase text-black/60">{label}</span>
      <span className="flex-1 text-right font-medium">{value}</span>
    </div>
  )
}

export function TradeInReceipt80mm({
  t, customer, branch, staff,
}: {
  t: {
    code: string
    createdAt: Date
    deviceName: string
    imei: string
    condition: string | null
    quotedPrice: number
    payMethod: string
    customerIdCard: string
    note: string | null
  }
  customer: { name: string | null; phone: string } | null
  branch: { name: string; address: string | null; phone: string | null } | null
  staff: { name: string } | null
}) {
  return (
    <div
      className="mx-auto bg-white p-2 text-black"
      style={{ width: "80mm", fontFamily: "monospace", fontSize: "11px" }}
    >
      <div className="text-center leading-tight">
        <div className="text-base font-bold">{SHOP.name.toUpperCase()}</div>
        <div className="text-[10px]">{branch?.name}</div>
        {branch?.address && <div className="text-[10px]">{branch.address}</div>}
        {branch?.phone && <div className="text-[10px]">ĐT: {branch.phone}</div>}
      </div>

      <div className="my-1.5 border-t border-dashed border-black" />
      <div className="text-center">
        <div className="text-sm font-bold">PHIẾU THU MUA MÁY CŨ</div>
        <div className="text-[10px]">Số: {t.code}</div>
        <div className="text-[10px]">{fmt(t.createdAt)}</div>
      </div>

      <div className="my-1.5 border-t border-dashed border-black" />
      <div className="space-y-0.5">
        <Row label="Người bán" value={customer?.name || "—"} />
        <Row label="ĐT" value={customer?.phone} />
        <Row label="CCCD" value={t.customerIdCard} />
      </div>

      <div className="my-1.5 border-t border-dashed border-black" />
      <div className="border border-black p-1.5">
        <div className="text-center text-sm font-bold">{t.deviceName}</div>
        <div className="mt-1 text-center text-[10px] uppercase">IMEI / Serial</div>
        <div className="text-center text-sm font-bold tracking-wide">{t.imei}</div>
        {t.condition && (
          <div className="mt-1 text-center text-[10px]">Tình trạng: {t.condition}</div>
        )}
      </div>

      <div className="my-1.5 border-t border-dashed border-black" />
      <div className="flex justify-between text-base font-bold">
        <span>SỐ TIỀN TRẢ</span>
        <span>{formatVND(t.quotedPrice)}</span>
      </div>
      <div className="flex justify-between text-[10px]">
        <span>Hình thức</span>
        <span>{METHOD_VI[t.payMethod] ?? t.payMethod}</span>
      </div>
      {t.note && <div className="mt-1 text-[10px] italic">Ghi chú: {t.note}</div>}

      <div className="my-1.5 border-t border-dashed border-black" />
      <div className="text-[9px] leading-snug">
        <div className="font-bold">CAM KẾT CỦA NGƯỜI BÁN:</div>
        <div>
          Tôi xác nhận máy trên thuộc quyền sở hữu hợp pháp của tôi, không phải
          tài sản trộm cắp, cầm cố hay tranh chấp. Tôi đã nhận đủ số tiền ghi
          trên phiếu và chịu trách nhiệm trước pháp luật về nguồn gốc máy.
        </div>
      </div>

      <div className="mt-3 text-[10px]">
        <div>NV thu: {staff?.name ?? "—"}</div>
        <div className="mt-2 flex justify-between">
          <span>Người bán máy</span>
          <span>Người thu máy</span>
        </div>
        <div className="mt-8 flex justify-between text-[9px] text-black/60">
          <span>(ký, ghi rõ họ tên)</span>
          <span>(ký, ghi rõ họ tên)</span>
        </div>
      </div>

      <div className="my-1.5 border-t border-dashed border-black" />
      <div className="text-center text-[9px] font-bold">
        Cảm ơn quý khách — Chất lượng · Giá · Hậu mãi
      </div>
    </div>
  )
}
