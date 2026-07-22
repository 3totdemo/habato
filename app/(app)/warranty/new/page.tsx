"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { findUnitForWarranty, createWarranty } from "@/actions/warranty"
import { formatNumber, parseVND } from "@/lib/utils"
import { CustomerSearchDropdown } from "@/components/shared/customer-search-dropdown"
import { QuickAddCustomerModal } from "@/components/shared/quick-add-customer-modal"
import { BarcodeScanner } from "@/components/shared/barcode-scanner"
import {
  REPAIR_TYPES,
  DEFAULT_REPAIR_PLACES,
  repairPlaceCls,
} from "@/lib/repair-meta"
import { getRepairPlaces } from "@/actions/warranty"
import { useEffect } from "react"
import { SHOP } from "@/lib/shop-config"
import {
  ArrowLeft,
  User,
  Wrench,
  Check,
  UserPlus,
  X,
  Search,
  KeyRound,
  Package,
  Camera,
} from "lucide-react"

/**
 * Tạo phiếu Care+ — /warranty/new  (BẢN TIẾP NHẬN CHUẨN SỬA CHỮA)
 *
 * ✅ IMEI/Serial là TUỲ CHỌN — máy hỏng/không lên nguồn vẫn tiếp nhận được.
 *    Nút "Tra" chỉ để TỰ ĐIỀN khi máy shop đã bán (tiện lợi, không bắt buộc).
 * ✅ Gom đủ trường theo phiếu giấy: mật khẩu, đồ kèm theo, dự kiến thời gian/chi phí.
 */

type PickedCustomer = { id: string; name: string; phone: string }

export default function NewWarrantyPage() {
  const router = useRouter()

  // Khách
  const [customer, setCustomer] = useState<PickedCustomer | null>(null)
  const [custQuery, setCustQuery] = useState("")
  const [showQuickAdd, setShowQuickAdd] = useState(false)

  // Máy
  const [imei, setImei] = useState("")
  const [showScanner, setShowScanner] = useState(false)
  const [shopUnitId, setShopUnitId] = useState<string | null>(null) // có = máy shop đã bán
  const [deviceName, setDeviceName] = useState("")
  const [devicePassword, setDevicePassword] = useState("")
  const [accessories, setAccessories] = useState("")

  // Tình trạng & dự kiến
  const [issue, setIssue] = useState("")
  const [estimatedReturn, setEstimatedReturn] = useState("")
  const [estimatedCost, setEstimatedCost] = useState("")

  // 🆕 PHÂN LOẠI & NƠI SỬA — để quản lý đơn sửa theo nhóm việc
  const [repairType, setRepairType] = useState("")
  const [repairPlace, setRepairPlace] = useState("")
  // Danh sách thợ đã từng dùng — tự lớn theo thực tế, không cần khai báo
  const [placeOptions, setPlaceOptions] = useState<string[]>(DEFAULT_REPAIR_PLACES)

  useEffect(() => {
    getRepairPlaces().then((list) => {
      if (list?.length) {
        // Gộp gợi ý mặc định + thợ đã từng dùng, bỏ trùng
        const merged = Array.from(new Set([...list, ...DEFAULT_REPAIR_PLACES]))
        setPlaceOptions(merged)
      }
    })
  }, [])

  const [note, setNote] = useState("") // ghi chú, dồn vào cuối issue
  const [error, setError] = useState("")
  const [looking, setLooking] = useState(false)
  const [pending, startTransition] = useTransition()

  // Nút "Tra" IMEI — CHỈ để tự điền nếu là máy shop. Không bắt buộc.
  async function handleLookup() {
    if (!imei.trim()) return
    setError("")
    setLooking(true)
    const result: any = await findUnitForWarranty(imei)
    setLooking(false)

    if (result?.unit) {
      // Máy shop đã bán → tự điền
      setShopUnitId(result.unit.id)
      setDeviceName(result.unit.productName || deviceName)
      if (result.unit.customer && !customer) setCustomer(result.unit.customer)
      setError("")
    } else {
      // Máy lạ / chưa bán / không thấy → vẫn nhận, coi như máy ngoài
      setShopUnitId(null)
      setError("") // không chặn — chỉ là không tự điền được
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    if (!customer) return setError("Phải chọn khách hàng")
    if (!shopUnitId && !deviceName.trim())
      return setError("Phải nhập TÊN MÁY")
    if (!issue.trim()) return setError("Phải ghi tình trạng máy lúc nhận")

    const fullIssue = note.trim()
      ? `${issue.trim()}\n[Lưu ý] ${note.trim()}`
      : issue.trim()

    startTransition(async () => {
      const base: any = {
        customerId: customer.id,
        issue: fullIssue,
        devicePassword: devicePassword.trim() || undefined,
        accessories: accessories.trim() || undefined,
        estimatedReturn: estimatedReturn.trim() || undefined,
        estimatedCost: estimatedCost ? parseVND(estimatedCost) : undefined,
        repairType: repairType || undefined, // 🆕
        repairPlace: repairPlace.trim() || undefined, // 🆕
      }
      const payload = shopUnitId
        ? { ...base, unitId: shopUnitId }
        : { ...base, deviceName: deviceName.trim(), externalImei: imei.trim() || undefined }

      const result: any = await createWarranty(payload)
      if (result?.error) return setError(result.error)
      router.push(`/warranty/${result.warrantyId}`)
    })
  }

  return (
    <div className="p-6 max-w-2xl mx-auto">
      {/* Header */}
      <div className="mb-6 flex items-center gap-3">
        <Button asChild variant="ghost" size="icon">
          <Link href="/warranty">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div>
          <h1 className="text-2xl font-bold">Tạo phiếu {SHOP.careBrand}</h1>
          <p className="text-sm text-muted-foreground">
            Tiếp nhận máy sửa chữa · máy không lên nguồn vẫn nhận được
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* 1. KHÁCH HÀNG */}
        <Card className="p-5">
          <div className="mb-3 flex items-center gap-2">
            <div className="grid h-6 w-6 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
              1
            </div>
            <h2 className="font-semibold">Khách hàng</h2>
          </div>

          {customer ? (
            <div className="flex items-center justify-between rounded-md border bg-secondary/30 p-3">
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-muted-foreground" />
                <div>
                  <p className="font-medium">{customer.name || "(chưa có tên)"}</p>
                  <p className="text-xs text-muted-foreground">{customer.phone}</p>
                </div>
              </div>
              <Button type="button" variant="ghost" size="sm" onClick={() => setCustomer(null)}>
                <X className="mr-1 h-3 w-3" /> Đổi khách
              </Button>
            </div>
          ) : (
            <div className="relative">
              <div className="flex gap-2">
                <Input
                  value={custQuery}
                  onChange={(e) => setCustQuery(e.target.value)}
                  placeholder="Gõ SĐT để tìm khách..."
                  className="flex-1"
                  inputMode="numeric"
                />
                <Button type="button" variant="outline" onClick={() => setShowQuickAdd(true)}>
                  <UserPlus className="mr-1 h-4 w-4" /> Khách mới
                </Button>
              </div>
              {custQuery.trim().length >= 3 && (
                <CustomerSearchDropdown
                  query={custQuery}
                  onSelect={(c: any) => {
                    setCustomer({ id: c.id, name: c.name, phone: c.phone })
                    setCustQuery("")
                  }}
                  onClose={() => setCustQuery("")}
                />
              )}
            </div>
          )}
        </Card>

        {/* 2. MÁY */}
        <Card className="p-5">
          <div className="mb-3 flex items-center gap-2">
            <div className="grid h-6 w-6 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
              2
            </div>
            <h2 className="font-semibold">Thông tin máy</h2>
          </div>

          <div className="space-y-3">
            {/* Tên máy — BẮT BUỘC */}
            <div>
              <label className="text-xs font-semibold uppercase text-muted-foreground">
                Tên máy <span className="text-destructive">*</span>
              </label>
              <Input
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                placeholder="VD: iPhone 11 Pro Max · Samsung S22..."
                className="mt-1"
              />
            </div>

            {/* IMEI/Serial — TUỲ CHỌN */}
            <div>
              <label className="text-xs font-semibold uppercase text-muted-foreground">
                IMEI / Serial{" "}
                <span className="font-normal normal-case text-muted-foreground">
                  (không bắt buộc — bỏ trống nếu máy không lên nguồn)
                </span>
              </label>
              <div className="mt-1 flex gap-2">
                <Input
                  value={imei}
                  onChange={(e) => {
                    setImei(e.target.value)
                    setShopUnitId(null)
                  }}
                  placeholder="Nhập nếu máy còn đọc được IMEI/Serial"
                  className="flex-1 font-mono"
                />
                <Button type="button" variant="outline" onClick={handleLookup} disabled={looking || !imei.trim()}>
                  <Search className="mr-1 h-4 w-4" />
                  {looking ? "..." : "Tra"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowScanner(true)}
                  aria-label="Quét mã IMEI/Serial bằng camera"
                >
                  <Camera className="h-4 w-4" />
                </Button>
              </div>

              {showScanner && (
                <BarcodeScanner
                  onDetected={(code) => {
                    setImei(code.trim())
                    setShopUnitId(null)
                    setShowScanner(false)
                  }}
                  onClose={() => setShowScanner(false)}
                />
              )}
              {shopUnitId && (
                <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-green-700">
                  <Check className="h-3 w-3" /> Máy shop đã bán — đã tự điền tên máy & khách
                </p>
              )}
            </div>

            {/* Mật khẩu */}
            <div>
              <label className="flex items-center gap-1 text-xs font-semibold uppercase text-muted-foreground">
                <KeyRound className="h-3 w-3" /> Mật khẩu / Mã mở khoá
              </label>
              <Input
                value={devicePassword}
                onChange={(e) => setDevicePassword(e.target.value)}
                placeholder="VD: 1234 · hình chữ Z · vân tay ngón cái..."
                className="mt-1"
              />
            </div>

            {/* Đồ kèm theo */}
            <div>
              <label className="flex items-center gap-1 text-xs font-semibold uppercase text-muted-foreground">
                <Package className="h-3 w-3" /> Đồ kèm theo (nhận & trả cho khách)
              </label>
              <Input
                value={accessories}
                onChange={(e) => setAccessories(e.target.value)}
                placeholder="VD: SIM · ốp · thẻ nhớ · sạc · hộp..."
                className="mt-1"
              />
            </div>
          </div>
        </Card>

        {/* 3. TÌNH TRẠNG & DỰ KIẾN */}
        <Card className="p-5">
          <div className="mb-3 flex items-center gap-2">
            <div className="grid h-6 w-6 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
              3
            </div>
            <h2 className="font-semibold">Tình trạng & dự kiến</h2>
          </div>

          <div className="space-y-3">
            {/* Tình trạng lúc nhận — BẮT BUỘC */}
            <div>
              <label className="text-xs font-semibold uppercase text-muted-foreground">
                Tình trạng máy lúc nhận <span className="text-destructive">*</span>
              </label>
              <textarea
                value={issue}
                onChange={(e) => setIssue(e.target.value)}
                rows={3}
                placeholder="VD: Vỡ màn góc trên · không lên nguồn · loạn cảm ứng · trầy lưng..."
                className="mt-1 w-full rounded-md border p-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  Thời gian dự kiến
                </label>
                <Input
                  value={estimatedReturn}
                  onChange={(e) => setEstimatedReturn(e.target.value)}
                  placeholder="VD: 2-3 ngày · trong ngày..."
                  className="mt-1"
                />
              </div>
              <div>
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  Chi phí dự kiến (báo khách)
                </label>
                <Input
                  value={estimatedCost ? formatNumber(parseVND(estimatedCost)) : ""}
                  onChange={(e) => setEstimatedCost(e.target.value)}
                  placeholder="0"
                  inputMode="numeric"
                  className="mt-1"
                />
              </div>
            </div>

            {/* Ghi chú */}
            <div>
              <label className="text-xs font-semibold uppercase text-muted-foreground">
                Lưu ý thêm
              </label>
              <Input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="VD: khách dặn giữ lại màn cũ · máy đã sửa nơi khác..."
                className="mt-1"
              />
            </div>
          </div>
        </Card>

        {/* ═══ 🆕 4. PHÂN LOẠI & NƠI SỬA ═══ */}
        <Card className="p-5">
          <div className="mb-3 flex items-center gap-2">
            <div className="grid h-6 w-6 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
              4
            </div>
            <h2 className="font-semibold">Phân loại & Nơi sửa</h2>
          </div>

          <div className="space-y-4">
            {/* PHÂN LOẠI */}
            <div>
              <label className="text-xs font-semibold uppercase text-muted-foreground">
                Phân loại phiếu
              </label>
              <p className="mb-2 mt-0.5 text-[11px] text-muted-foreground">
                Chọn nhóm việc để cuối tháng lọc ra được: sửa cho khách bao nhiêu
                phiếu, bảo hành lại bao nhiêu, máy nhà bao nhiêu.
              </p>
              <div className="flex flex-wrap gap-2">
                {REPAIR_TYPES.map((t) => {
                  const on = repairType === t.key
                  return (
                    <button
                      key={t.key}
                      type="button"
                      title={t.hint}
                      onClick={() => setRepairType(on ? "" : t.key)}
                      className={`rounded-lg border-2 px-3 py-2 text-xs font-bold transition ${
                        on
                          ? `${t.cls} ring-2 ring-primary/40`
                          : "border-gray-200 bg-white text-gray-600 hover:border-gray-400"
                      }`}
                    >
                      {t.label}
                    </button>
                  )
                })}
              </div>
              {repairType && (
                <p className="mt-1.5 text-[11px] italic text-muted-foreground">
                  {REPAIR_TYPES.find((t) => t.key === repairType)?.hint}
                </p>
              )}
            </div>

            {/* NƠI SỬA */}
            <div>
              <label className="text-xs font-semibold uppercase text-muted-foreground">
                Nơi sửa / Thợ nhận máy
              </label>
              <p className="mb-2 mt-0.5 text-[11px] text-muted-foreground">
                Gõ tên mới một lần là lần sau tự có trong gợi ý.
              </p>
              <Input
                value={repairPlace}
                onChange={(e) => setRepairPlace(e.target.value)}
                placeholder="VD: A Vương sửa · Sửa tại shop..."
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {placeOptions.map((x) => {
                  const on = repairPlace.trim().toLowerCase() === x.trim().toLowerCase()
                  return (
                    <button
                      key={x}
                      type="button"
                      onClick={() => setRepairPlace(on ? "" : x)}
                      className={`rounded-full border-2 px-3 py-1 text-xs font-bold transition ${
                        on
                          ? `${repairPlaceCls(x)} ring-2 ring-primary/50`
                          : `${repairPlaceCls(x)} opacity-60 hover:opacity-100`
                      }`}
                    >
                      {x}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        </Card>

        {error && (

          <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}

        <Button type="submit" size="lg" disabled={pending} className="w-full">
          <Wrench className="mr-2 h-4 w-4" />
          {pending ? "Đang tạo phiếu..." : "Tạo phiếu & In biên nhận"}
        </Button>
      </form>

      {showQuickAdd && (
        <QuickAddCustomerModal
          defaultPhone={custQuery}
          onCreated={(c) => {
            setCustomer(c)
            setShowQuickAdd(false)
            setCustQuery("")
          }}
          onClose={() => setShowQuickAdd(false)}
        />
      )}
    </div>
  )
}