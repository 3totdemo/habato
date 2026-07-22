"use client"

import { formatVND, formatIMEI } from "@/lib/utils"
import { SHOP } from "@/lib/shop-config"

/**
 * ============================================================================
 * HOÁ ĐƠN SỬA CHỮA 80mm — in khi TRẢ MÁY & THU TIỀN
 * ----------------------------------------------------------------------------
 * Khác với "Biên nhận tiếp nhận" (in lúc NHẬN máy):
 *   Biên nhận  → khách giữ để đến lấy máy, chưa có tiền
 *   Hoá đơn    → khách giữ làm bằng chứng ĐÃ TRẢ TIỀN + hạn BẢO HÀNH SAU SỬA
 *
 * Chủ shop yêu cầu "in đơn giản" nên phiếu này chỉ đúng những gì cần:
 * ai · máy gì · sửa gì · bao nhiêu tiền · bảo hành đến bao giờ.
 * ============================================================================
 */

interface Props {
  invoice: {
    orderCode: string
    warrantyCode: string
    paidAt: Date
    total: number
    paidAmount: number
    method: string
    /** Bảo hành sau sửa — chữ tự do do shop nhập */
    postWarranty: string | null
    solution: string | null
    /** 🆕 TÍCH ĐIỂM */
    pointsEarned?: number
    pointsBalance?: number
    issue: string
    deviceLabel: string
    imei: string | null
  }
  customer: { name: string; phone: string } | null
  branch: { name: string; address: string | null; phone: string | null }
  staff: { name: string }
}

const METHOD_VI: Record<string, string> = {
  CASH: "Tiền mặt",
  TRANSFER: "Chuyển khoản",
  CARD: "Quẹt thẻ",
  MIXED: "Tiền mặt + CK",
}

function fmt(d: Date): string {
  return new Date(d).toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh", // máy chủ chạy UTC — bắt buộc khai
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function Row({ label, value }: { label: string; value: string }) {
  if (!value) return null
  return (
    <div className="flex gap-2 leading-snug">
      <span className="shrink-0 text-[10px] uppercase text-black/60">{label}</span>
      <span className="flex-1 text-right font-medium">{value}</span>
    </div>
  )
}

export function RepairInvoice80mm({ invoice, customer, branch, staff }: Props) {
  const conno = Math.max(0, invoice.total - invoice.paidAmount)

  return (
    <div
      className="mx-auto bg-white p-2 text-black"
      style={{ width: "80mm", fontFamily: "monospace", fontSize: "11px" }}
    >
      {/* ── Đầu phiếu ── */}
      <div className="text-center leading-tight">
        <div className="text-base font-bold">{SHOP.name.toUpperCase()}</div>
        <div className="text-[10px]">{branch.name}</div>
        {branch.address && <div className="text-[10px]">{branch.address}</div>}
        {branch.phone && <div className="text-[10px]">ĐT: {branch.phone}</div>}
      </div>

      <div className="my-1.5 border-t border-dashed border-black" />

      <div className="text-center">
        <div className="text-sm font-bold">HOÁ ĐƠN SỬA CHỮA</div>
        <div className="text-[10px]">Số: {invoice.orderCode}</div>
        <div className="text-[10px]">Phiếu nhận: {invoice.warrantyCode}</div>
        <div className="text-[10px]">{fmt(invoice.paidAt)}</div>
      </div>

      <div className="my-1.5 border-t border-dashed border-black" />

      {/* ── Khách & máy ── */}
      <div className="space-y-0.5">
        <Row label="Khách" value={customer?.name || "Khách lẻ"} />
        <Row label="ĐT" value={customer?.phone || ""} />
        <Row label="Máy" value={invoice.deviceLabel} />
        <Row
          label="IMEI"
          value={invoice.imei ? formatIMEI(invoice.imei) : ""}
        />
      </div>

      <div className="my-1.5 border-t border-dashed border-black" />

      {/* ── Nội dung sửa ── */}
      <div className="space-y-1">
        <div>
          <div className="text-[10px] uppercase text-black/60">Lỗi báo</div>
          <div className="leading-snug">{invoice.issue}</div>
        </div>
        {invoice.solution && (
          <div>
            <div className="text-[10px] uppercase text-black/60">Đã xử lý</div>
            <div className="leading-snug">{invoice.solution}</div>
          </div>
        )}
      </div>

      <div className="my-1.5 border-t border-dashed border-black" />

      {/* ── Tiền ── */}
      <div className="space-y-0.5">
        <div className="flex justify-between text-sm font-bold">
          <span>TỔNG TIỀN</span>
          <span>{formatVND(invoice.total)}</span>
        </div>
        <div className="flex justify-between">
          <span>Khách trả</span>
          <span>{formatVND(invoice.paidAmount)}</span>
        </div>
        {conno > 0 && (
          <div className="flex justify-between font-bold">
            <span>CÒN NỢ</span>
            <span>{formatVND(conno)}</span>
          </div>
        )}
        <div className="flex justify-between text-[10px]">
          <span>Hình thức</span>
          <span>{METHOD_VI[invoice.method] ?? invoice.method}</span>
        </div>
      </div>

      {/* 🆕 ĐIỂM THƯỞNG — sửa chữa hưởng mức gấp 3 lần mua máy */}
      {((invoice.pointsEarned ?? 0) > 0 ||
        (invoice.pointsBalance ?? 0) > 0) && (
        <>
          <div className="my-1.5 border-t border-dashed border-black" />
          <div className="border border-black p-1.5 text-center">
            {(invoice.pointsEarned ?? 0) > 0 && (
              <div className="text-[10px]">
                Lần này cộng <b>+{invoice.pointsEarned} điểm</b>
              </div>
            )}
            {(invoice.pointsBalance ?? 0) > 0 && (
              <div className="text-sm font-bold">
                Tổng điểm: {invoice.pointsBalance}
              </div>
            )}
            <div className="text-[9px]">
              Đổi lấy phụ kiện hoặc trừ tiền sửa lần sau · hạn 12 tháng
            </div>
          </div>
        </>
      )}

      {/* ── Bảo hành sau sửa — phần khách quan tâm nhất ── */}
      {invoice.postWarranty && (
        <>
          <div className="my-1.5 border-t border-dashed border-black" />
          <div className="border border-black p-1.5 text-center">
            <div className="text-[10px] uppercase">Bảo hành sau sửa</div>
            <div className="text-sm font-bold leading-tight">
              {invoice.postWarranty}
            </div>
          </div>
        </>
      )}

      <div className="my-1.5 border-t border-dashed border-black" />

      <div className="text-[10px] leading-snug">
        <div>NV thu: {staff.name}</div>
        <div className="mt-1.5 text-center">
          Vui lòng giữ hoá đơn để được bảo hành.
        </div>
        <div className="text-center">Tra cứu: {SHOP.domain}/tra-cuu-imei</div>
        <div className="mt-1 text-center font-bold">
          Cảm ơn quý khách — Chất lượng · Giá · Hậu mãi
        </div>
      </div>
    </div>
  )
}
