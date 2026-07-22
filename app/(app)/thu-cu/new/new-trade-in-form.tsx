"use client"

import { useState, useEffect, useTransition } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { SearchableSelect } from "@/components/shared/searchable-select"
import { createTradeIn, suggestTradeInPrice } from "@/actions/trade-in"
import { lookupCustomerByPhone } from "@/actions/reservation"
import { QuickAddCustomerModal } from "@/components/shared/quick-add-customer-modal"
import { formatNumber, parseVND, formatVND, cn } from "@/lib/utils"
import {
  ArrowLeft,
  Loader2,
  AlertTriangle,
  Recycle,
  ShieldAlert,
  TrendingUp,
  UserPlus,
} from "lucide-react"

/**
 * ============================================================================
 * THU MÁY CŨ CỦA KHÁCH
 * ----------------------------------------------------------------------------
 * Thứ tự các bước bám theo đúng cách nhân viên làm ngoài quầy:
 *   1. Cầm máy lên xem → gõ tên máy, IMEI, tình trạng
 *   2. Chốt giá (có gợi ý từ những lần thu trước)
 *   3. Hỏi SĐT + CCCD khách
 *   4. Trả tiền
 *
 * CCCD để ở bước 3 chứ không phải bước 1: hỏi giấy tờ ngay khi khách vừa
 * bước vào thì mất thiện cảm. Xem máy, báo giá xong, khách đồng ý bán rồi
 * mới xin giấy tờ — tự nhiên hơn nhiều.
 * ============================================================================
 */

const CONDITIONS = [
  "Zin All · HT 98-99%",
  "Zin All · HT 95-97%",
  "Đã thay pin",
  "Đã thay màn",
  "Có lỗi nhẹ",
  "Máy lỗi · cần sửa",
]

export function NewTradeInForm({
  branches,
  currentBranchId,
  products,
}: {
  branches: { id: string; name: string }[]
  currentBranchId: string
  products: { id: string; name: string; sku: string }[]
}) {
  const router = useRouter()
  const [pending, start] = useTransition()

  const [deviceName, setDeviceName] = useState("")
  const [productId, setProductId] = useState("")
  const [imei, setImei] = useState("")
  const [condition, setCondition] = useState(CONDITIONS[0])
  const [price, setPrice] = useState("")
  const [hint, setHint] = useState<any>(null)

  const [phone, setPhone] = useState("")
  const [name, setName] = useState("")
  const [cccd, setCccd] = useState("")
  const [cus, setCus] = useState<any>(null)
  // 🆕 Khách mới → mở form hồ sơ đầy đủ, giống POS và Đơn đặt
  const [showAdd, setShowAdd] = useState(false)

  const [payMethod, setPayMethod] = useState<"CASH" | "TRANSFER">("CASH")
  const [branchId, setBranchId] = useState(currentBranchId)
  const [note, setNote] = useState("")
  const [err, setErr] = useState("")

  /* Gợi ý giá thu theo tên máy */
  useEffect(() => {
    const q = deviceName.trim()
    if (q.length < 3) {
      setHint(null)
      return
    }
    const t = setTimeout(async () => {
      const r = await suggestTradeInPrice(q)
      setHint(r)
    }, 500)
    return () => clearTimeout(t)
  }, [deviceName])

  /* Tra khách theo SĐT */
  useEffect(() => {
    const p = phone.replace(/\D/g, "")
    if (p.length < 9) {
      setCus(null)
      return
    }
    const t = setTimeout(async () => {
      const r: any = await lookupCustomerByPhone(p)
      setCus(r)
      if (r?.found && r.name) setName(r.name)
    }, 400)
    return () => clearTimeout(t)
  }, [phone])

  const priceNum = parseVND(price)

  function submit() {
    setErr("")
    if (!deviceName.trim()) return setErr("Ghi rõ tên máy thu vào")
    if (imei.replace(/\s/g, "").length < 6) return setErr("Nhập IMEI / Serial của máy")
    if (priceNum <= 0) return setErr("Nhập giá thu")
    if (phone.replace(/\D/g, "").length < 9) return setErr("Nhập SĐT khách")
    if (cccd.replace(/\s/g, "").length < 9)
      return setErr("Bắt buộc nhập CCCD — bằng chứng nguồn gốc máy")

    start(async () => {
      const r: any = await createTradeIn({
        phone,
        customerName: name.trim() || undefined,
        customerIdCard: cccd.trim(),
        deviceName: deviceName.trim(),
        imei: imei.trim(),
        condition,
        quotedPrice: priceNum,
        payMethod,
        branchId,
        productId: productId || undefined,
        note: note.trim() || undefined,
      })
      if (r?.error) return setErr(r.error)
      router.push(`/thu-cu/${r.id}/phieu`)
    })
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4 md:p-6">
      <div className="flex items-center gap-2">
        <Link
          href="/thu-cu"
          className="grid h-9 w-9 place-items-center rounded-full hover:bg-secondary"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold">
            <Recycle className="h-5 w-5 text-primary" /> Thu máy cũ
          </h1>
          <p className="text-xs text-muted-foreground">
            Máy vào kho ở trạng thái <b>chờ kỹ thuật kiểm</b> — chưa bán được ngay
          </p>
        </div>
      </div>

      {/* 1 · Máy */}
      <Card className="p-4">
        <p className="mb-3 text-sm font-semibold">1 · Máy thu vào</p>

        <label className="text-xs font-semibold uppercase text-muted-foreground">
          Tên máy <span className="text-red-600">*</span>
        </label>
        <Input
          value={deviceName}
          onChange={(e) => setDeviceName(e.target.value)}
          placeholder="VD: iPhone 12 Pro Max 256G Xanh"
          autoFocus
          className="mt-1 h-11"
        />

        <label className="mt-3 block text-xs font-semibold uppercase text-muted-foreground">
          Xếp vào model nào{" "}
          <span className="font-normal normal-case text-muted-foreground">
            (không bắt buộc)
          </span>
        </label>
        <div className="mt-1">
          <SearchableSelect
            value={productId}
            onChange={setProductId}
            placeholder="Gõ tên model để tìm..."
            options={products.map((p) => ({
              value: p.id,
              label: p.name,
              sub: p.sku,
            }))}
          />
        </div>
        <p className="mt-1 rounded-md bg-blue-50 px-2.5 py-2 text-[11px] text-blue-900">
          💡 <b>Không thấy model phù hợp thì cứ bỏ trống.</b> Máy sẽ vào mục
          &ldquo;Máy cũ chờ phân loại&rdquo;, và kỹ thuật sẽ xếp vào đúng model
          lúc kiểm máy. Anh/chị không cần chờ ai tạo mã.
        </p>

        <label className="mt-3 block text-xs font-semibold uppercase text-muted-foreground">
          IMEI / Serial <span className="text-red-600">*</span>
        </label>
        <Input
          value={imei}
          onChange={(e) => setImei(e.target.value.toUpperCase())}
          placeholder="Quét hoặc gõ tay"
          className="mt-1 h-11 font-mono"
        />

        <label className="mt-3 block text-xs font-semibold uppercase text-muted-foreground">
          Tình trạng lúc thu{" "}
          <span className="font-normal normal-case text-muted-foreground">
            — gõ tay thoải mái, nút bên dưới chỉ là lối tắt
          </span>
        </label>
        <Input
          value={condition}
          onChange={(e) => setCondition(e.target.value)}
          className="mt-1 h-11"
        />
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {CONDITIONS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() =>
                setCondition((prev) =>
                  prev.trim() === c ? c : prev.trim() ? `${prev.trim()} · ${c}` : c
                )
              }
              className={cn(
                "rounded-full border px-2.5 py-1.5 text-[11px] font-medium",
                condition.includes(c)
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-gray-300"
              )}
            >
              {c}
            </button>
          ))}
        </div>
      </Card>

      {/* 2 · Giá */}
      <Card className="border-primary/40 bg-primary/5 p-4">
        <p className="mb-3 text-sm font-semibold">2 · Giá thu</p>

        <Input
          value={price ? formatNumber(parseVND(price)) : ""}
          onChange={(e) => setPrice(e.target.value)}
          placeholder="0"
          inputMode="numeric"
          className="h-12 text-right text-xl font-bold tabular"
        />

        {hint?.found && (
          <div className="mt-2 rounded-md border border-emerald-300 bg-emerald-50 p-2.5">
            <p className="flex items-center gap-1 text-[11px] font-semibold text-emerald-900">
              <TrendingUp className="h-3 w-3" />
              Shop đã thu {hint.count} máy tương tự · TB{" "}
              <b>{formatNumber(hint.avg)}đ</b> · từ {formatNumber(hint.min)}đ đến{" "}
              {formatNumber(hint.max)}đ
            </p>
            <ul className="mt-1 space-y-0.5">
              {hint.history.map((h: any, i: number) => (
                <li key={i} className="text-[10px] text-emerald-800">
                  {formatNumber(h.price)}đ · {h.condition ?? "—"}
                  {h.repairCost > 0 && ` · sửa thêm ${formatNumber(h.repairCost)}đ`}
                </li>
              ))}
            </ul>
          </div>
        )}

        {hint?.found === false && deviceName.trim().length >= 3 && (
          <p className="mt-2 text-[11px] text-muted-foreground">
            Chưa từng thu model này — chưa có giá tham khảo.
          </p>
        )}

        <div className="mt-3 flex gap-2">
          {(
            [
              ["CASH", "Trả tiền mặt"],
              ["TRANSFER", "Chuyển khoản"],
            ] as const
          ).map(([v, l]) => (
            <button
              key={v}
              type="button"
              onClick={() => setPayMethod(v)}
              className={cn(
                "h-11 flex-1 rounded-lg border-2 text-sm font-semibold",
                payMethod === v
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-gray-200 bg-white"
              )}
            >
              {l}
            </button>
          ))}
        </div>
      </Card>

      {/* 3 · Khách + giấy tờ */}
      <Card className="p-4">
        <p className="mb-3 text-sm font-semibold">3 · Khách bán máy</p>

        <label className="text-xs font-semibold uppercase text-muted-foreground">
          Số điện thoại <span className="text-red-600">*</span>
        </label>
        <Input
          value={phone}
          onChange={(e) => setPhone(e.target.value.replace(/[^\d]/g, ""))}
          placeholder="09xxxxxxxx"
          inputMode="numeric"
          className="mt-1 h-11 tabular"
        />

        {cus?.found && (
          <p className="mt-1 text-[11px] font-medium text-emerald-700">
            ✅ Khách cũ — {cus.name || "(chưa có tên)"} · {cus.orderCount} đơn
          </p>
        )}

        {cus?.found === false && phone.replace(/\D/g, "").length >= 9 && (
          <div className="mt-2 rounded-md border border-blue-200 bg-blue-50 p-2.5">
            <p className="text-[11px] text-blue-900">
              🆕 <b>Khách mới.</b> Gõ tên ở dưới là đủ — hoặc nhập hồ sơ đầy đủ
              để CSKH còn chăm sau này.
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
          Tên khách {cus?.found === false && <span className="text-red-600">*</span>}
        </label>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nguyễn Văn A"
          className="mt-1 h-11"
        />

        <div className="mt-3 rounded-lg border-2 border-amber-400 bg-amber-50 p-3">
          <label className="flex items-center gap-1.5 text-xs font-bold uppercase text-amber-900">
            <ShieldAlert className="h-4 w-4" />
            Số CCCD <span className="text-red-600">*</span>
          </label>
          <Input
            value={cccd}
            onChange={(e) => setCccd(e.target.value.replace(/[^\d]/g, ""))}
            placeholder="12 số trên căn cước"
            inputMode="numeric"
            className="mt-1 h-11 font-mono"
          />
          <p className="mt-1 text-[11px] text-amber-900">
            Bắt buộc. Đây là <b>bằng chứng nguồn gốc máy</b> — thu phải máy không
            rõ nguồn gốc là rắc rối pháp lý thật. Số này được lưu vào phiếu, giữ
            nguyên kể cả sau này hồ sơ khách có sửa.
          </p>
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

        <label className="mt-3 block text-xs font-semibold uppercase text-muted-foreground">
          Ghi chú
        </label>
        <Input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="VD: máy còn hộp sạc · khách hẹn quay lại đổi máy mới"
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
          <Recycle className="mr-2 h-4 w-4" />
        )}
        {pending
          ? "Đang lưu…"
          : `Thu máy${priceNum > 0 ? ` · trả khách ${formatVND(priceNum)}` : ""} & In phiếu`}
      </Button>

      <div className="h-8" />

      {/* 🆕 Form hồ sơ đầy đủ — dùng chung với POS và Đơn đặt */}
      {showAdd && (
        <QuickAddCustomerModal
          defaultPhone={phone}
          onCreated={(c) => {
            setPhone(c.phone)
            setName(c.name)
            setShowAdd(false)
            lookupCustomerByPhone(c.phone).then(setCus)
          }}
          onClose={() => setShowAdd(false)}
        />
      )}
    </div>
  )
}
