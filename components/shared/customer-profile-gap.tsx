"use client"

import { useState, useEffect, useTransition } from "react"
import Link from "next/link"
import { checkPhoneExists, fillCustomerProfile } from "@/actions/customer"
import { cn } from "@/lib/utils"
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  UserCheck,
  ClipboardCheck,
} from "lucide-react"

const vnd = (n: number) => n.toLocaleString("vi-VN") + "đ"

const SEGMENT_VI: Record<string, string> = {
  NEW: "Mới",
  ACTIVE: "Đang hoạt động",
  LOYAL: "Trung thành",
  VIP: "VIP",
  AT_RISK: "Nguy cơ rời bỏ",
  CHURNED: "Đã rời bỏ",
}

/* ==========================================================================
 * ① CẢNH BÁO SĐT ĐÃ TỒN TẠI
 *
 *    Vấn đề cũ: createCustomer() GỘP vào khách trùng SĐT, nhưng không báo gì.
 *    Nhân viên gõ tên mới, bấm Tạo, thấy "thành công" → tưởng tạo khách mới.
 *    Thực ra vừa gộp vào một khách đã có. Im lặng.
 *
 *    Giờ: gõ đủ 10 số → hiện ngay khách đó là ai. Trước khi bấm.
 * ========================================================================== */
export function PhoneExistsWarning({
  phone,
  onExists,
}: {
  phone: string
  onExists?: (exists: boolean) => void
}) {
  const [hit, setHit] = useState<any>(null)
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    const digits = phone.replace(/\D/g, "")
    if (digits.length < 10) {
      setHit(null)
      onExists?.(false)
      return
    }

    let cancelled = false
    setChecking(true)

    // Chờ 400ms sau khi ngừng gõ — không bắn truy vấn mỗi phím
    const t = setTimeout(async () => {
      const r = await checkPhoneExists(phone)
      if (cancelled) return
      setChecking(false)
      if (r?.exists) {
        setHit(r.customer)
        onExists?.(true)
      } else {
        setHit(null)
        onExists?.(false)
      }
    }, 400)

    return () => {
      cancelled = true
      clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone])

  if (checking) {
    return (
      <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
        <Loader2 className="h-3 w-3 animate-spin" /> Đang kiểm tra SĐT...
      </p>
    )
  }

  if (!hit) return null

  return (
    <div className="mt-2 rounded-lg border-2 border-amber-400 bg-amber-50 p-3">
      <p className="mb-1.5 flex items-center gap-1.5 text-sm font-bold text-amber-900">
        <AlertTriangle className="h-4 w-4" />
        SĐT này ĐÃ CÓ trong hệ thống
      </p>

      <div className="rounded-md bg-white p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <UserCheck className="h-4 w-4 text-muted-foreground" />
          <Link
            href={`/customers/${hit.id}`}
            className="font-bold hover:underline"
          >
            {hit.name || "(chưa có tên)"}
          </Link>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold">
            {SEGMENT_VI[hit.segment] ?? hit.segment}
          </span>
          <span className="ml-auto text-xs text-muted-foreground">
            {hit.orderCount} đơn · {vnd(hit.totalSpent)}
            {hit.totalDebt > 0 && (
              <b className="text-red-700"> · Nợ {vnd(hit.totalDebt)}</b>
            )}
          </span>
        </div>
      </div>

      <p className="mt-2 text-xs leading-relaxed text-amber-900">
        <b>Không tạo khách mới được.</b> Nếu đúng là người này, hãy{" "}
        <Link href={`/customers/${hit.id}`} className="font-bold underline">
          mở hồ sơ của họ
        </Link>{" "}
        và bổ sung thông tin còn thiếu. Tạo trùng là <b>chia đôi lịch sử mua hàng</b> của
        một người thành hai — rồi không ai biết họ là VIP.
      </p>
    </div>
  )
}

/* ==========================================================================
 * ② BỔ SUNG HỒ SƠ CÒN THIẾU — dùng ngay tại quầy
 *
 *    Anh viết: "dưới 80% thì bắt nhân viên bổ sung".
 *
 *    KHÔNG khoá cứng nút Thanh toán. Khoá cứng thì khách đứng chờ, nhân viên
 *    không bán được, khách bỏ đi. Và nhân viên sẽ lách: gõ "Nguyễn Văn A",
 *    sinh nhật 01/01/1990. Data rác TỆ HƠN data trống — vì ta tin nó.
 *
 *    Thay vào đó: bắt PHẢI CHỌN — điền thật, hoặc bấm "khách không cho".
 *    Cả hai đều là hành vi đúng. Chỉ im lặng bỏ qua là không được.
 * ========================================================================== */
export function ProfileGapFiller({
  customerId,
  profileScore,
  missing,
  compact,
  onSaved,
}: {
  customerId: string
  profileScore: number
  /** Trường còn thiếu: "Tên" | "Sinh nhật" | "Địa chỉ" | "Zalo/Facebook" */
  missing: string[]
  compact?: boolean
  onSaved?: (newScore: number) => void
}) {
  const [open, setOpen] = useState(!compact)
  const [pending, start] = useTransition()
  const [done, setDone] = useState(false)
  const [score, setScore] = useState(profileScore)
  const [err, setErr] = useState("")

  const [f, setF] = useState({
    name: "",
    birthday: "",
    address: "",
    facebook: "",
  })
  const [refused, setRefused] = useState(false)

  if (done || score >= 80) {
    return (
      <p className="mt-2 flex items-center gap-1 text-xs font-medium text-emerald-700">
        <CheckCircle2 className="h-3.5 w-3.5" />
        Hồ sơ khách đã đủ ({score}%)
      </p>
    )
  }

  const need = (k: string) => missing.includes(k)
  const canSave =
    (need("Tên") && f.name.trim()) ||
    (need("Sinh nhật") && (f.birthday || refused)) ||
    (need("Địa chỉ") && f.address.trim()) ||
    (need("Zalo/Facebook") && f.facebook.trim())

  function save() {
    setErr("")
    start(async () => {
      const r = await fillCustomerProfile({
        customerId,
        name: f.name || undefined,
        birthday: f.birthday || null,
        birthdayRefused: refused,
        address: f.address || undefined,
        facebook: f.facebook || undefined,
      })
      if (r.error) {
        setErr(r.error)
        return
      }
      setScore(r.profileScore ?? score)
      onSaved?.(r.profileScore ?? score)
      if ((r.profileScore ?? 0) >= 80) setDone(true)
    })
  }

  return (
    <div className="mt-2 rounded-lg border-2 border-red-300 bg-red-50 p-3">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-1.5 text-left"
      >
        <ClipboardCheck className="h-4 w-4 shrink-0 text-red-700" />
        <span className="text-sm font-bold text-red-900">
          Hồ sơ khách mới {score}% — thiếu: {missing.join(" · ")}
        </span>
        <span className="ml-auto text-xs font-medium text-red-700 underline">
          {open ? "Thu gọn" : "Bổ sung ngay"}
        </span>
      </button>

      {open && (
        <div className="mt-2.5 space-y-2">
          {need("Tên") && (
            <input
              value={f.name}
              onChange={(e) => setF({ ...f, name: e.target.value })}
              placeholder="Tên khách (hỏi: 'em ghi tên anh/chị là gì ạ?')"
              className="h-9 w-full rounded-md border border-red-200 px-2.5 text-sm outline-none focus:border-red-500"
            />
          )}

          {need("Sinh nhật") && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={f.birthday}
                onChange={(e) => setF({ ...f, birthday: e.target.value })}
                disabled={refused}
                className="h-9 flex-1 rounded-md border border-red-200 px-2.5 text-sm disabled:bg-slate-100"
              />
              <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-red-800">
                <input
                  type="checkbox"
                  checked={refused}
                  onChange={(e) => {
                    setRefused(e.target.checked)
                    if (e.target.checked) setF({ ...f, birthday: "" })
                  }}
                  className="h-3.5 w-3.5 accent-red-600"
                />
                Khách không cho
              </label>
            </div>
          )}

          {need("Địa chỉ") && (
            <input
              value={f.address}
              onChange={(e) => setF({ ...f, address: e.target.value })}
              placeholder="Địa chỉ (xã/phường là đủ)"
              className="h-9 w-full rounded-md border border-red-200 px-2.5 text-sm outline-none focus:border-red-500"
            />
          )}

          {need("Zalo/Facebook") && (
            <input
              value={f.facebook}
              onChange={(e) => setF({ ...f, facebook: e.target.value })}
              placeholder="Zalo / Facebook (thường trùng SĐT)"
              className="h-9 w-full rounded-md border border-red-200 px-2.5 text-sm outline-none focus:border-red-500"
            />
          )}

          {err && <p className="text-xs font-medium text-red-700">{err}</p>}

          <button
            type="button"
            onClick={save}
            disabled={pending || !canSave}
            className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md bg-red-600 text-sm font-bold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {canSave ? "Lưu bổ sung" : "Điền ít nhất 1 mục"}
          </button>

          <p className="text-[11px] leading-relaxed text-red-800">
            Sinh nhật là <b>cớ gọi tự nhiên nhất trong năm</b>. Không hỏi bây giờ thì
            <b> mất vĩnh viễn</b> — khách đi rồi không gọi lại chỉ để hỏi ngày sinh được.
          </p>
        </div>
      )}
    </div>
  )
}