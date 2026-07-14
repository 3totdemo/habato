// app/(app)/pos/credit-sale-panel.tsx
//
// GIAO DIỆN BÁN NỢ — mảnh ghép cuối cùng.
//
// ⚠️ FILE NÀY KHÔNG CHỨA LUẬT. Mọi luật nằm ở actions/debt.ts + lib/debt-limits.ts.
//    Nó chỉ: (1) gọi checkDebtAllowed để soi trước, (2) gom dữ liệu cho createOrder.
//    Backend vẫn kiểm tra lại lần nữa — UI chỉ là lớp kính, không phải lớp khoá.

"use client"

import { useEffect, useState } from "react"
import { checkDebtAllowed } from "@/actions/debt"
import { DEBT_LIMITS } from "@/lib/debt-limits"
import { formatVND } from "@/lib/utils"

type DebtType = "CREDIT" | "INSTALLMENT" | "FINANCE"

/** Khớp CHÍNH XÁC các field công nợ trong CreateOrderSchema (actions/order.ts) */
export type DebtPayload = {
  paidAmount: number
  dueDate?: string
  debtType?: DebtType
  financeCompany?: string
  debtNote?: string
  /** POS PHẢI khoá nút Thanh toán khi cờ này bật */
  blocked: boolean
}

const FINANCE_COMPANIES = ["Home Credit", "FE Credit", "HD Saison", "Mirae Asset", "Khác"]

/** Tỷ lệ khách phải trả trước tối thiểu = 1 − MAX_DEBT_RATIO (mặc định 70%) */
const MIN_PAID_RATE = 1 - DEBT_LIMITS.MAX_DEBT_RATIO

function toInput(d: Date) {
  return d.toISOString().slice(0, 10)
}
function addDays(n: number) {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return d
}

export default function CreditSalePanel({
  total,
  customerId,
  customerName,
  onChange,
}: {
  total: number
  customerId?: string | null
  customerName?: string | null
  onChange: (p: DebtPayload) => void
}) {
  const [on, setOn] = useState(false)
  const [debtType, setDebtType] = useState<DebtType>("CREDIT")
  const [paid, setPaid] = useState(0)
  const [dueDate, setDueDate] = useState(toInput(addDays(7)))
  const [company, setCompany] = useState("")
  const [note, setNote] = useState("")
  const [check, setCheck] = useState<any>(null)
  const [checking, setChecking] = useState(false)

  const debt = Math.max(0, total - paid)
  const isFinance = debtType === "FINANCE"
  const minPaid = Math.round(total * MIN_PAID_RATE)

  /* ── Soi trước bằng CHÍNH hàm backend dùng — UI không tự chế luật ── */
  useEffect(() => {
    if (!on || !customerId || debt <= 0) {
      setCheck(null)
      return
    }
    let alive = true
    setChecking(true)
    const t = setTimeout(() => {
      checkDebtAllowed({ customerId, total, paidAmount: paid, debtType })
        .then((r) => alive && setCheck(r))
        .finally(() => alive && setChecking(false))
    }, 350)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [on, customerId, total, paid, debtType, debt])

  /* ── Điều kiện khoá nút Thanh toán ── */
  const noNote = !note.trim()
  const noCompany = isFinance && !company
  const noDue = !isFinance && !dueDate
  const blocked =
    on &&
    debt > 0 &&
    (noNote || noCompany || noDue || !!check?.blocked || !!check?.needApproval)

  /* ── Bắn dữ liệu lên POS ── */
  useEffect(() => {
    onChange(
      !on || debt <= 0
        ? { paidAmount: total, blocked: false }
        : {
            paidAmount: paid,
            dueDate: isFinance ? undefined : dueDate || undefined,
            debtType,
            financeCompany: isFinance ? company : undefined,
            debtNote: note.trim() || undefined,
            blocked,
          }
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, paid, dueDate, debtType, company, note, blocked, total])

  return (
    <div className="rounded-xl border bg-white p-4 space-y-3">
      {/* Bật/tắt bán nợ */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => {
            setOn(false)
            setPaid(0)
          }}
          className={`rounded-lg border-2 py-3 text-sm font-semibold ${
            !on
              ? "border-emerald-600 bg-emerald-50 text-emerald-700"
              : "border-gray-200 text-gray-500 hover:border-gray-300"
          }`}
        >
          💵 Khách trả đủ
        </button>
        <button
          type="button"
          onClick={() => {
            setOn(true)
            setPaid(minPaid) // mặc định đúng mức tối thiểu, không mặc định 0
          }}
          className={`rounded-lg border-2 py-3 text-sm font-semibold ${
            on
              ? "border-red-600 bg-red-50 text-red-700"
              : "border-gray-200 text-gray-500 hover:border-gray-300"
          }`}
        >
          🧾 Bán nợ / Trả góp
        </button>
      </div>

      {on && (
        <>
          {/* ── Hình thức nợ: quyết định AI LÀ NGƯỜI NỢ ── */}
          <div className="space-y-1.5">
            {(
              [
                ["CREDIT", "Nợ tiền mặt", "Khách quen thiếu vài ngày. Shop tự đòi."],
                [
                  "INSTALLMENT",
                  "Trả góp — SHOP tự thu",
                  "Cho vay dài hạn. Chỉ Chủ shop / Quản trị / Quản lý được duyệt.",
                ],
                [
                  "FINANCE",
                  "Trả góp qua CTY TÀI CHÍNH",
                  "Home Credit, FE… — KHÁCH KHÔNG NỢ SHOP.",
                ],
              ] as const
            ).map(([v, label, hint]) => (
              <button
                key={v}
                type="button"
                onClick={() => setDebtType(v)}
                className={`w-full rounded-lg border-2 px-3 py-2 text-left ${
                  debtType === v
                    ? v === "FINANCE"
                      ? "border-slate-500 bg-slate-50"
                      : "border-red-500 bg-red-50"
                    : "border-gray-200 hover:border-gray-300"
                }`}
              >
                <p className="text-sm font-semibold text-gray-900">{label}</p>
                <p className="text-xs text-gray-500">{hint}</p>
              </button>
            ))}
          </div>

          {/* ── FINANCE: làm rõ ai nợ ai ── */}
          {isFinance && (
            <>
              <div className="rounded-lg border-2 border-slate-300 bg-slate-50 p-3 text-sm">
                <p className="font-bold text-slate-800">ℹ️ Khách KHÔNG nợ shop</p>
                <p className="mt-1 text-slate-700">
                  Công ty tài chính giải ngân phần còn lại. Khoản này{" "}
                  <b>không vào công nợ khách</b> và <b>không sinh việc đòi nợ</b> — CSKH
                  sẽ không gọi làm phiền khách.
                </p>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-600">
                  Công ty tài chính <span className="text-red-500">*</span>
                </label>
                <select
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  className={`w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-gray-900 ${
                    noCompany ? "border-red-400" : ""
                  }`}
                >
                  <option value="">— Chọn công ty —</option>
                  {FINANCE_COMPANIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          {/* ── Khách trả trước ── */}
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">
              Khách trả trước — tối thiểu{" "}
              <b>{formatVND(minPaid)}</b> ({Math.round(MIN_PAID_RATE * 100)}%)
            </label>
            <input
              type="number"
              min={0}
              max={total}
              value={paid || ""}
              onChange={(e) => setPaid(Math.min(total, Number(e.target.value) || 0))}
              className="w-full rounded-lg border px-3 py-2 text-right text-lg font-semibold tabular-nums outline-none focus:border-gray-900"
            />
            <div className="mt-2 flex gap-1.5">
              {[MIN_PAID_RATE, 0.8, 0.9].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setPaid(Math.round(total * r))}
                  className="rounded-md border px-2.5 py-1 text-xs text-gray-600 hover:bg-gray-50"
                >
                  {Math.round(r * 100)}%
                </button>
              ))}
            </div>
          </div>

          {/* ── Hạn trả — nợ không hạn là nợ dễ mất nhất ── */}
          {!isFinance && (
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-600">
                Hạn trả nốt <span className="text-red-500">*</span>
              </label>
              <input
                type="date"
                value={dueDate}
                min={toInput(new Date())}
                onChange={(e) => setDueDate(e.target.value)}
                className={`w-full rounded-lg border px-3 py-2 outline-none focus:border-gray-900 ${
                  noDue ? "border-red-400" : ""
                }`}
              />
              <div className="mt-2 flex gap-1.5">
                {(debtType === "INSTALLMENT" ? [30, 90, 180] : [3, 7, 15]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDueDate(toInput(addDays(d)))}
                    className="rounded-md border px-2.5 py-1 text-xs text-gray-600 hover:bg-gray-50"
                  >
                    {d} ngày
                  </button>
                ))}
              </div>
              {noDue && (
                <p className="mt-1 text-xs text-red-600">
                  Nợ không hạn = không có mốc nào để giục, hệ thống không sinh việc đòi
                  nợ được. Đây là loại nợ dễ mất nhất.
                </p>
              )}
            </div>
          )}

          {/* ── Lý do cho nợ — BẮT BUỘC ── */}
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">
              Lý do cho nợ <span className="text-red-500">*</span>
            </label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="VD: Khách quen 3 năm, hẹn trả thứ 6"
              className={`w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-gray-900 ${
                noNote ? "border-red-400" : ""
              }`}
            />
            {noNote && (
              <p className="mt-1 text-xs text-red-600">
                Bắt buộc. Sau này thất thoát, đây là thứ truy được trách nhiệm.
              </p>
            )}
          </div>

          {/* ── Kết quả soi từ backend ── */}
          {!customerId && (
            <Box tone="amber" title="Khách mới / chưa chọn khách">
              Bán nợ bắt buộc có SĐT + Tên. Hệ thống sẽ kiểm tra lại khi bấm Thanh toán.
            </Box>
          )}
          {checking && <p className="text-xs text-gray-400">Đang kiểm tra công nợ…</p>}
          {check?.blocked && (
            <Box tone="red" title="⛔ KHÔNG ĐƯỢC BÁN NỢ">
              {check.reason}
            </Box>
          )}
          {check?.needApproval && (
            <Box tone="amber" title="⚠️ CẦN QUẢN LÝ DUYỆT">
              {check.reason}
              <br />
              <b>
                Nhân viên bán không tự bấm được. Quản lý phải đăng nhập và tự tạo đơn
                này.
              </b>
            </Box>
          )}
          {check?.ok && check?.warning && (
            <Box tone="amber" title="⚠️ Lưu ý">
              {check.warning}
            </Box>
          )}
          {check?.ok && !check?.warning && !isFinance && (
            <Box tone="green" title={`✅ ${customerName || "Khách"} sạch nợ`}>
              Được phép bán nợ.
            </Box>
          )}

          {/* ── Chốt số ── */}
          <div className="rounded-lg bg-gray-900 p-3 text-white">
            <Row label="Tổng đơn" value={formatVND(total)} />
            <Row label="Khách trả trước" value={formatVND(paid)} />
            <div className="my-2 border-t border-white/20" />
            <div className="flex items-center justify-between">
              <span
                className={`text-sm font-semibold ${
                  isFinance ? "text-slate-300" : "text-red-300"
                }`}
              >
                {isFinance ? "CTY TÀI CHÍNH TRẢ" : "KHÁCH CÒN NỢ"}
              </span>
              <span
                className={`text-xl font-bold tabular-nums ${
                  isFinance ? "text-slate-300" : "text-red-300"
                }`}
              >
                {formatVND(debt)}
              </span>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between py-0.5 text-sm">
      <span className="text-white/60">{label}</span>
      <span className="font-medium tabular-nums">{value}</span>
    </div>
  )
}

function Box({
  tone,
  title,
  children,
}: {
  tone: "red" | "amber" | "green"
  title: string
  children: React.ReactNode
}) {
  const c = {
    red: "border-red-500 bg-red-50 text-red-800",
    amber: "border-amber-400 bg-amber-50 text-amber-800",
    green: "border-emerald-400 bg-emerald-50 text-emerald-800",
  }[tone]
  return (
    <div className={`whitespace-pre-line rounded-lg border-2 p-3 text-sm ${c}`}>
      <p className="font-bold">{title}</p>
      <p className="mt-1">{children}</p>
    </div>
  )
}