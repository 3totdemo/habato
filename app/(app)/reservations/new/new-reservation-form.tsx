"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { createReservation, lookupCustomerByPhone } from "@/actions/reservation"
import { QuickAddCustomerModal } from "@/components/shared/quick-add-customer-modal"
import { useEffect } from "react"
import { formatNumber, parseVND, formatVND, cn } from "@/lib/utils"
import {
  ArrowLeft,
  Loader2,
  AlertTriangle,
  CalendarClock,
  UserPlus,
} from "lucide-react"

/**
 * ============================================================================
 * TẠO ĐƠN ĐẶT — MỘT BƯỚC DUY NHẤT
 * ----------------------------------------------------------------------------
 * Nhân viên đang nhắn tin với khách, không có thời gian điền form dài rồi mở
 * form thứ hai để nhận cọc. Nên gộp làm một.
 *
 * BẮT BUỘC đúng 2 ô: SĐT và khách muốn mua gì. Còn lại tuỳ chọn hết.
 * Cọc để trống = khách chưa cọc, đơn vào trạng thái "Đang tư vấn" — vẫn theo
 * dõi được, vẫn có việc CSKH gọi lại.
 * ============================================================================
 */

const METHODS = [
  { v: "TRANSFER", label: "Chuyển khoản" },
  { v: "CASH", label: "Tiền mặt" },
  { v: "CARD", label: "Quẹt thẻ" },
] as const

export function NewReservationForm({
  branches,
  currentBranchId,
}: {
  branches: { id: string; name: string }[]
  currentBranchId: string
}) {
  const router = useRouter()
  const [pending, start] = useTransition()

  const [phone, setPhone] = useState("")
  const [name, setName] = useState("")
  const [want, setWant] = useState("")
  const [price, setPrice] = useState("")
  const [branchId, setBranchId] = useState(currentBranchId)
  const [expected, setExpected] = useState("")
  const [deposit, setDeposit] = useState("")
  // Chuyển khoản để trước vì thực tế khách cọc từ xa là chính
  const [method, setMethod] = useState<string>("TRANSFER")
  const [note, setNote] = useState("")
  const [err, setErr] = useState("")

  /* 🆕 TRA KHÁCH THEO SĐT — chống mỗi lần gõ một kiểu tên cho cùng một người.
   * Gõ xong 9-10 số là tự tra, có rồi thì điền sẵn tên và khoá lại. */
  const [cus, setCus] = useState<any>(null)
  const [looking, setLooking] = useState(false)
  /* 🆕 Khách MỚI thì mở form hồ sơ đầy đủ (giống POS) — không chỉ có mỗi tên.
   * Đây là lúc duy nhất nhân viên có khách trước mặt để hỏi sinh nhật, địa
   * chỉ... Bỏ lỡ là hồ sơ trống mãi, CSKH sau này không có gì để chăm. */
  const [showAdd, setShowAdd] = useState(false)

  useEffect(() => {
    const p = phone.replace(/\D/g, "")
    if (p.length < 9) {
      setCus(null)
      return
    }
    setLooking(true)
    const t = setTimeout(async () => {
      const r = await lookupCustomerByPhone(p)
      setCus(r)
      // Khách cũ đã có tên → điền sẵn, khỏi gõ lại
      if (r?.found && r.name) setName(r.name)
      setLooking(false)
    }, 400)
    return () => clearTimeout(t)
  }, [phone])

  const isOld = cus?.found === true
  const hasOldName = isOld && !!cus?.name

  const depositNum = parseVND(deposit)
  /* Người gõ chỉ toàn chữ số → là giá chính xác; có chữ → là mô tả */
  const laSo = /^[\d.,\s]+$/.test(price.trim()) && price.trim() !== ""
  const priceNum = laSo ? parseVND(price) : 0
  const conLai = priceNum > 0 ? Math.max(0, priceNum - depositNum) : 0

  function submit() {
    setErr("")
    if (phone.replace(/\D/g, "").length < 9) {
      return setErr("Nhập số điện thoại khách — đây là khoá để nhận diện khi khách đến mua")
    }
    if (!want.trim()) {
      return setErr("Ghi rõ khách muốn mua gì (VD: iPhone 14 Pro Max 256 Tím)")
    }

    start(async () => {
      const r: any = await createReservation({
        phone,
        customerName: name.trim() || undefined,
        wantNote: want.trim(),
        branchId,
        quotedText: price.trim() || undefined,
        expectedDate: expected || undefined,
        depositAmount: depositNum || undefined,
        depositMethod: depositNum > 0 ? (method as any) : undefined,
        note: note.trim() || undefined,
      })
      if (r?.error) return setErr(r.error)
      router.push(`/reservations/${r.id}`)
    })
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4 md:p-6">
      <div className="flex items-center gap-2">
        <Link
          href="/reservations"
          className="grid h-9 w-9 place-items-center rounded-full hover:bg-secondary"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold">
            <CalendarClock className="h-5 w-5 text-primary" /> Tạo đơn đặt
          </h1>
          <p className="text-xs text-muted-foreground">
            Chỉ cần SĐT và khách muốn mua gì — còn lại điền sau cũng được
          </p>
        </div>
      </div>

      {/* 1. Khách */}
      <Card className="p-4">
        <p className="mb-3 text-sm font-semibold">1 · Khách hàng</p>

        <label className="text-xs font-semibold uppercase text-muted-foreground">
          Số điện thoại <span className="text-red-600">*</span>
        </label>
        <Input
          value={phone}
          onChange={(e) => setPhone(e.target.value.replace(/[^\d]/g, ""))}
          placeholder="09xxxxxxxx"
          inputMode="numeric"
          autoFocus
          className="mt-1 h-11 text-lg font-semibold tabular"
        />
        <p className="mt-1 text-[11px] text-muted-foreground">
          Đây là khoá để khi khách đến mua, POS tự nhận ra đơn này và trừ cọc.
        </p>

        {/* 🆕 KẾT QUẢ TRA KHÁCH */}
        {looking && (
          <p className="mt-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" /> Đang tra hồ sơ khách…
          </p>
        )}

        {!looking && isOld && (
          <div className="mt-2 rounded-lg border-2 border-emerald-300 bg-emerald-50 p-2.5">
            <p className="text-sm font-bold text-emerald-900">
              ✅ Khách cũ — {cus.name || "(chưa có tên)"}
            </p>
            <p className="mt-0.5 text-[11px] text-emerald-800">
              {cus.orderCount} đơn đã mua
              {cus.points > 0 && ` · ${cus.points} điểm`}
              {cus.totalDebt > 0 &&
                ` · đang nợ ${cus.totalDebt.toLocaleString("vi-VN")}đ`}
              {cus.lastOrderAt &&
                ` · mua gần nhất ${new Date(cus.lastOrderAt).toLocaleDateString(
                  "vi-VN",
                  { timeZone: "Asia/Ho_Chi_Minh" }
                )}`}
            </p>

            {/* Cảnh báo trùng đơn — quan trọng hơn cả */}
            {cus.openReservations?.length > 0 && (
              <div className="mt-2 rounded-md border border-amber-400 bg-amber-50 p-2">
                <p className="text-[11px] font-bold text-amber-900">
                  ⚠ Khách này đang có {cus.openReservations.length} đơn đặt chưa
                  đóng — kiểm tra kẻo tạo trùng:
                </p>
                <ul className="mt-1 space-y-0.5">
                  {cus.openReservations.map((r: any) => (
                    <li key={r.id} className="text-[11px] text-amber-900">
                      <Link
                        href={`/reservations/${r.id}`}
                        className="font-mono underline"
                      >
                        {r.code}
                      </Link>{" "}
                      · {r.wantNote}
                      {r.depositLeft > 0 &&
                        ` · đã cọc ${r.depositLeft.toLocaleString("vi-VN")}đ`}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {!looking && cus?.found === false && phone.replace(/\D/g, "").length >= 9 && (
          <div className="mt-2 rounded-md border border-blue-200 bg-blue-50 p-2.5">
            <p className="text-[11px] text-blue-900">
              🆕 <b>Khách mới.</b> Gõ tên ở dưới là đủ để tạo đơn — hoặc bấm nút
              dưới đây để nhập hồ sơ đầy đủ (sinh nhật, địa chỉ, Zalo…).
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-2 w-full border-blue-400 text-blue-900"
              onClick={() => setShowAdd(true)}
            >
              <UserPlus className="mr-1 h-4 w-4" /> Thêm khách hàng mới (đầy đủ)
            </Button>
          </div>
        )}

        <label className="mt-3 block text-xs font-semibold uppercase text-muted-foreground">
          Tên khách{" "}
          {cus?.found === false && <span className="text-red-600">*</span>}
        </label>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nguyễn Văn A"
          disabled={hasOldName}
          className="mt-1 h-11 disabled:bg-secondary disabled:font-semibold"
        />
        {hasOldName && (
          <p className="mt-1 text-[11px] text-muted-foreground">
            Tên lấy từ hồ sơ đã có, không sửa ở đây. Cần đổi thì vào{" "}
            <Link
              href={`/customers/${cus.id}`}
              className="font-medium text-primary underline"
            >
              hồ sơ khách
            </Link>{" "}
            — sửa một chỗ, cả hệ thống theo.
          </p>
        )}
      </Card>

      {/* 2. Muốn mua gì */}
      <Card className="p-4">
        <p className="mb-3 text-sm font-semibold">2 · Khách muốn mua gì</p>

        <label className="text-xs font-semibold uppercase text-muted-foreground">
          Mô tả <span className="text-red-600">*</span>
        </label>
        <Input
          value={want}
          onChange={(e) => setWant(e.target.value)}
          placeholder="VD: iPhone 14 Pro Max 256G Tím, còn BH hãng"
          className="mt-1 h-11"
        />
        <p className="mt-1 text-[11px] text-muted-foreground">
          Ghi đúng lời khách. Chốt được máy cụ thể thì vào chi tiết đơn gắn IMEI sau.
        </p>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="text-xs font-semibold uppercase text-muted-foreground">
              Giá đã báo khách
            </label>
            {/* 🔄 SỬA 22/07 — NHẬN CẢ SỐ LẪN CHỮ.
                Lúc khách nhắn hỏi, nhiều khi chưa tìm được máy nên chưa chốt
                giá. Ép nhập số là nhân viên gõ đại, rồi khách nhớ đúng con số
                đó quay lại đòi — mất uy tín. Ghi đúng lời đã nói là an toàn. */}
            <Input
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="VD: 8.500.000 hoặc « hơn 8 triệu »"
              className="mt-1 h-11"
            />
            <p className="mt-1 text-[11px] text-muted-foreground">
              {laSo && priceNum > 0 ? (
                <>
                  Ghi nhận <b>{formatVND(priceNum)}</b> — sẽ tính được số còn
                  phải thu
                </>
              ) : price.trim() ? (
                <>Ghi nguyên chữ — chốt được giá thì vào sửa lại sau</>
              ) : (
                <>Chưa chốt giá thì bỏ trống, hoặc ghi « hơn 8 triệu »</>
              )}
            </p>
          </div>
          <div>
            <label className="text-xs font-semibold uppercase text-muted-foreground">
              Hẹn có hàng ngày
            </label>
            <Input
              type="date"
              value={expected}
              onChange={(e) => setExpected(e.target.value)}
              className="mt-1 h-11"
            />
            <p className="mt-1 text-[11px] text-muted-foreground">
              Giữ máy tới hết ngày hẹn + 4 ngày
            </p>
          </div>
        </div>

        {branches.length > 1 && (
          <div className="mt-3">
            <label className="text-xs font-semibold uppercase text-muted-foreground">
              Chi nhánh
            </label>
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="mt-1 h-11 w-full rounded-md border border-gray-300 bg-white px-3 text-sm"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </Card>

      {/* 3. Cọc */}
      <Card className="border-violet-300 bg-violet-50/40 p-4">
        <p className="mb-1 text-sm font-semibold">
          3 · Tiền cọc <span className="font-normal text-muted-foreground">(không bắt buộc)</span>
        </p>
        <p className="mb-3 text-[11px] text-violet-800">
          Tiền cọc là tiền shop <b>giữ hộ khách</b> — không tính vào doanh thu,
          nhưng vẫn vào Dòng tiền để cuối ngày khớp két.
        </p>

        <Input
          value={deposit ? formatNumber(parseVND(deposit)) : ""}
          onChange={(e) => setDeposit(e.target.value)}
          placeholder="Khách cọc bao nhiêu — bỏ trống nếu chưa cọc"
          inputMode="numeric"
          className="h-12 text-right text-lg font-bold tabular"
        />

        {depositNum > 0 && (
          <>
            <div className="mt-2 flex flex-wrap gap-2">
              {METHODS.map((m) => (
                <button
                  key={m.v}
                  type="button"
                  onClick={() => setMethod(m.v)}
                  className={cn(
                    "h-11 flex-1 rounded-lg border-2 px-3 text-sm font-semibold transition",
                    method === m.v
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-gray-200 bg-white"
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {priceNum > 0 && (
              <p className="mt-2 rounded-md bg-white px-3 py-2 text-sm">
                Giá báo {formatVND(priceNum)} − cọc {formatVND(depositNum)} ={" "}
                <b className="text-primary">còn lại {formatVND(conLai)}</b> khi
                khách đến lấy máy
              </p>
            )}
          </>
        )}

        <label className="mt-3 block text-xs font-semibold uppercase text-muted-foreground">
          Ghi chú
        </label>
        <Input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="VD: khách hẹn cuối tuần ghé, cần màu tím"
          className="mt-1 h-11"
        />
      </Card>

      {err && (
        <p className="flex items-start gap-1.5 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {err}
        </p>
      )}

      <Button onClick={submit} disabled={pending} size="lg" className="w-full">
        {pending ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <CalendarClock className="mr-2 h-4 w-4" />
        )}
        {pending
          ? "Đang lưu…"
          : depositNum > 0
          ? `Tạo đơn & nhận cọc ${formatVND(depositNum)}`
          : "Tạo đơn đặt"}
      </Button>

      <div className="h-8" />

      {/* 🆕 Form hồ sơ đầy đủ — dùng chung với POS, một luật cho cả app */}
      {showAdd && (
        <QuickAddCustomerModal
          defaultPhone={phone}
          onCreated={(c) => {
            setPhone(c.phone)
            setName(c.name)
            setShowAdd(false)
            // Tra lại để hiện khung "khách cũ" và khoá ô tên
            lookupCustomerByPhone(c.phone).then(setCus)
          }}
          onClose={() => setShowAdd(false)}
        />
      )}
    </div>
  )
}
