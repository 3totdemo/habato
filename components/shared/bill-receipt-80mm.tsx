"use client"

import { formatVND } from "@/lib/utils"
import { SHOP } from "@/lib/shop-config"

/**
 * ============================================================================
 * PHIẾU THU HỘ 80mm — BẰNG CHỨNG CHO KHÁCH GIỮ
 * ----------------------------------------------------------------------------
 * Đây là công cụ chống thất thoát mạnh nhất của cả tính năng:
 *   • Khách cầm phiếu về → có bằng chứng đã đưa tiền
 *   • Nhân viên biết khách có phiếu → không dám giữ tiền riêng
 *   • Cần đối chiếu với công ty tài chính → có ngay số hợp đồng và người thu
 *
 * Dòng miễn trừ ở cuối là bắt buộc: shop chỉ nộp giúp, việc bên tài chính ghi
 * nhận lúc nào nằm ngoài tầm shop. Không ghi rõ là dễ thành tranh chấp.
 * ============================================================================
 */

const METHOD_VI: Record<string, string> = {
  CASH: "Tiền mặt",
  TRANSFER: "Chuyển khoản",
  CARD: "Quẹt thẻ",
  MIXED: "Hỗn hợp",
}

function fmt(d: Date): string {
  return new Date(d).toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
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

export function BillReceipt80mm({
  bill,
  customer,
  branch,
  staff,
}: {
  bill: {
    code: string
    collectedAt: Date
    financeCompany: string
    contractNumber: string | null
    amount: number
    method: string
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
        <div className="text-sm font-bold">PHIẾU THU HỘ TRẢ GÓP</div>
        <div className="text-[10px]">Số: {bill.code}</div>
        <div className="text-[10px]">{fmt(bill.collectedAt)}</div>
      </div>

      <div className="my-1.5 border-t border-dashed border-black" />

      <div className="space-y-0.5">
        <Row label="Khách" value={customer?.name || "—"} />
        <Row label="ĐT" value={customer?.phone} />
      </div>

      <div className="my-1.5 border-t border-dashed border-black" />

      {/* Phần quan trọng nhất — đóng khung cho nổi */}
      <div className="border border-black p-1.5">
        <div className="text-center text-[10px] uppercase">Nộp cho</div>
        <div className="text-center text-sm font-bold">{bill.financeCompany}</div>
        {bill.contractNumber && (
          <>
            <div className="mt-1 text-center text-[10px] uppercase">
              Số hợp đồng
            </div>
            <div className="text-center text-base font-bold tracking-wide">
              {bill.contractNumber}
            </div>
          </>
        )}
      </div>

      <div className="my-1.5 border-t border-dashed border-black" />

      <div className="flex justify-between text-base font-bold">
        <span>SỐ TIỀN</span>
        <span>{formatVND(bill.amount)}</span>
      </div>
      <div className="flex justify-between text-[10px]">
        <span>Hình thức</span>
        <span>{METHOD_VI[bill.method] ?? bill.method}</span>
      </div>
      {bill.note && (
        <div className="mt-1 text-[10px] italic">Ghi chú: {bill.note}</div>
      )}

      <div className="my-1.5 border-t border-dashed border-black" />

      <div className="text-[10px] leading-snug">
        <div>NV thu: {staff?.name ?? "—"}</div>
        <div className="mt-2 flex justify-between">
          <span>Người nộp tiền</span>
          <span>Người thu tiền</span>
        </div>
        <div className="mt-6 flex justify-between text-[9px] text-black/60">
          <span>(ký, ghi rõ họ tên)</span>
          <span>(ký, ghi rõ họ tên)</span>
        </div>
      </div>

      <div className="my-1.5 border-t border-dashed border-black" />

      <div className="text-[9px] leading-snug">
        <div className="font-bold">LƯU Ý:</div>
        <div>
          Shop nhận tiền và nộp giúp quý khách, KHÔNG thu phí. Thời điểm công ty
          tài chính ghi nhận phụ thuộc hệ thống của họ. Quý khách vui lòng GIỮ
          PHIẾU NÀY và kiểm tra lại trên app/tin nhắn của công ty tài chính.
        </div>
        <div className="mt-1.5 text-center font-bold">
          Cảm ơn quý khách — Chất lượng · Giá · Hậu mãi
        </div>
      </div>
    </div>
  )
}
