"use client"

import { findUnitByIMEI } from "@/actions/product"
import { createOrder } from "@/actions/order"
import { useTransition, useState } from "react"
import { useRouter } from "next/navigation"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { BaTotScore } from "@/components/shared/ba-tot-score"
import { ProductSearchDropdown } from "@/components/shared/product-search-dropdown"
import { CustomerSearchDropdown } from "@/components/shared/customer-search-dropdown"
import { QuickAddCustomerModal } from "@/components/shared/quick-add-customer-modal"
import CreditSalePanel, { type DebtPayload } from "./credit-sale-panel" // 🆕 BÁN NỢ
import { formatVND, formatIMEI } from "@/lib/utils"
import {
  ScanLine,
  Trash2,
  User,
  UserPlus,
  CreditCard,
  Banknote,
  QrCode,
  SplitSquareHorizontal,
  Check,
  Package,
  Minus,
  Plus,
  ShieldCheck,
  Cake,
  Ban,
} from "lucide-react"

type CartLine = {
  id: string
  productId: string
  imei: string
  productName: string
  color: string
  salePrice: number
  originalPrice: number
  qualityGrade: string // ⚠️ nới lỏng — KHÔNG còn ép "A" | "B" | "C"
  condition: string | null // 🆕 tình trạng chữ tự do do người nhập gõ
  priceDiff: number | null
  warrantyMonths: number
  qty: number
  isAccessory: boolean
  maxStock: number
}

type PaymentMethod = "CASH" | "TRANSFER" | "CARD" | "MIXED"

export function POSClient({ branchId }: { branchId: string }) {
  const [cart, setCart] = useState<CartLine[]>([])
  const [imeiInput, setImeiInput] = useState("")
  const [customerPhone, setCustomerPhone] = useState("")
  const [customerName, setCustomerName] = useState("")
  const [customerBirthday, setCustomerBirthday] = useState("")
  const [birthdayRefused, setBirthdayRefused] = useState(false)
  const [showCustomerSearch, setShowCustomerSearch] = useState(false)
  const [linkedCustomerId, setLinkedCustomerId] = useState<string | null>(null)
  const [showAddCustomer, setShowAddCustomer] = useState(false)
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CASH")
  const [showSearch, setShowSearch] = useState(false)

  const [cashAmount, setCashAmount] = useState("")
  const [transferAmount, setTransferAmount] = useState("")

  const total = cart.reduce((s, l) => s + l.salePrice * l.qty, 0)

  /* ═══ 🆕 BÁN NỢ ═══
   * debtPayload do CreditSalePanel bắn lên. Khi không bán nợ: debtType = undefined.
   * debtKey: đổi số → React huỷ panel cũ dựng panel mới → reset sạch sau mỗi đơn. */
  const [debtPayload, setDebtPayload] = useState<DebtPayload>({
    paidAmount: 0,
    blocked: false,
  })
  const [debtKey, setDebtKey] = useState(0)

  const isDebtSale = !!debtPayload.debtType

  /** ⚠️ SỐ TIỀN KHÁCH TRẢ NGAY HÔM NAY — không phải tổng đơn.
   *  Mọi phép tính thanh toán (MIXED, tiền thừa/thiếu) phải bám con số này,
   *  vì actions/order.ts kiểm tra: cash + transfer === paidAmount, KHÔNG phải total. */
  const amountToPay = isDebtSale ? debtPayload.paidAmount : total

  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const cashNum = Number(cashAmount) || 0
  const transferNum = Number(transferAmount) || 0
  const totalPaid = cashNum + transferNum
  const remaining = amountToPay - totalPaid // 🆕 bám amountToPay

  // 🆕 CRM — giỏ có MÁY (IMEI) hay không. Bán máy = phải có khách.
  const hasDevice = cart.some((c) => !c.isAccessory)
  const phoneDigits = customerPhone.replace(/\D/g, "")
  const phoneReady = phoneDigits.length >= 9
  // Khách MỚI (chưa liên kết) → mới cần hỏi sinh nhật
  const isNewCustomer = !linkedCustomerId && phoneReady
  const birthdayAsked = customerBirthday !== "" || birthdayRefused

  // ===== Thêm MÁY (có IMEI) vào giỏ =====
  function addUnitToCart(unit: {
    id: string
    productId: string
    imei: string
    productName: string
    salePrice: number
    marketPrice: number | null
    qualityGrade?: string | null
    condition?: string | null // 🆕 tình trạng chữ tự do
  }) {
    if (cart.some((c) => !c.isAccessory && c.imei === unit.imei)) {
      alert("IMEI đã có trong giỏ")
      return
    }
    const priceDiff = unit.marketPrice
      ? Math.round(((unit.salePrice - unit.marketPrice) / unit.marketPrice) * 100)
      : null
    setCart((prev) => [
      ...prev,
      {
        id: unit.id,
        productId: unit.productId,
        imei: unit.imei,
        productName: unit.productName,
        color: "",
        salePrice: unit.salePrice,
        originalPrice: unit.salePrice,
        qualityGrade: unit.qualityGrade ?? "A",
        condition: unit.condition ?? null, // 🆕
        priceDiff,
        warrantyMonths: 12,
        qty: 1,
        isAccessory: false,
        maxStock: 1,
      },
    ])
    setImeiInput("")
    setShowSearch(false)
  }

  // ===== Thêm PHỤ KIỆN (không IMEI) vào giỏ =====
  function addAccessoryToCart(acc: {
    productId: string
    productName: string
    salePrice: number
    marketPrice: number | null
    stockQty: number
  }) {
    const existing = cart.find(
      (c) => c.isAccessory && c.productId === acc.productId
    )
    if (existing) {
      if (existing.qty >= acc.stockQty) {
        alert(`"${acc.productName}" chỉ còn ${acc.stockQty} cái trong kho`)
        return
      }
      setCart((prev) =>
        prev.map((c) =>
          c.isAccessory && c.productId === acc.productId
            ? { ...c, qty: c.qty + 1 }
            : c
        )
      )
    } else {
      const priceDiff = acc.marketPrice
        ? Math.round(
            ((acc.salePrice - acc.marketPrice) / acc.marketPrice) * 100
          )
        : null
      setCart((prev) => [
        ...prev,
        {
          id: `acc-${acc.productId}`,
          productId: acc.productId,
          imei: "",
          productName: acc.productName,
          color: "",
          salePrice: acc.salePrice,
          originalPrice: acc.salePrice,
          qualityGrade: "A",
          condition: null, // phụ kiện không có tình trạng máy
          priceDiff,
          warrantyMonths: 6,
          qty: 1,
          isAccessory: true,
          maxStock: acc.stockQty,
        },
      ])
    }
    setImeiInput("")
    setShowSearch(false)
  }

  // Sửa giá bán 1 dòng trong giỏ
  function updateLinePrice(index: number, newPrice: number) {
    setCart((prev) =>
      prev.map((line, i) =>
        i === index ? { ...line, salePrice: newPrice } : line
      )
    )
  }

  // Sửa số lượng phụ kiện (không vượt tồn kho)
  function updateLineQty(index: number, delta: number) {
    setCart((prev) =>
      prev.map((line, i) => {
        if (i !== index) return line
        const newQty = line.qty + delta
        if (newQty < 1) return line
        if (line.isAccessory && newQty > line.maxStock) {
          alert(`Chỉ còn ${line.maxStock} cái trong kho`)
          return line
        }
        return { ...line, qty: newQty }
      })
    )
  }

  // Sửa thời gian bảo hành 1 dòng trong giỏ
  function updateLineWarranty(index: number, months: number) {
    setCart((prev) =>
      prev.map((line, i) =>
        i === index ? { ...line, warrantyMonths: Math.max(0, months) } : line
      )
    )
  }

  // Tính ngày hết hạn BH để nhân viên nói với khách
  function warrantyEndDate(months: number): string {
    if (!months) return "Không bảo hành"
    const d = new Date()
    d.setMonth(d.getMonth() + months)
    return d.toLocaleDateString("vi-VN")
  }

  async function handleScanIMEI(e: React.FormEvent) {
    e.preventDefault()
    const result = await findUnitByIMEI(imeiInput, branchId)
    if (result.error) {
      alert(result.error)
      return
    }
    const u = result.unit!
    addUnitToCart({
      id: u.id,
      productId: u.productId,
      imei: u.imei,
      productName: u.productName,
      salePrice: u.salePrice,
      marketPrice: u.marketPrice,
      qualityGrade: u.qualityGrade,
      condition: u.condition, // 🆕 mang tình trạng thật vào giỏ
    })
  }

  function handleCashChange(v: string) {
    setCashAmount(v)
    const cash = Number(v) || 0
    if (v && amountToPay > 0) {
      const auto = amountToPay - cash // 🆕
      setTransferAmount(auto >= 0 ? String(auto) : "0")
    }
  }
  function handleTransferChange(v: string) {
    setTransferAmount(v)
    const transfer = Number(v) || 0
    if (v && amountToPay > 0) {
      const auto = amountToPay - transfer // 🆕
      setCashAmount(auto >= 0 ? String(auto) : "0")
    }
  }

  function handleChangePayment(k: PaymentMethod) {
    setPaymentMethod(k)
    if (k !== "MIXED") {
      setCashAmount("")
      setTransferAmount("")
    } else {
      const half = Math.round(amountToPay / 2) // 🆕
      setCashAmount(String(half))
      setTransferAmount(String(amountToPay - half))
    }
  }

  function handleCheckout() {
    if (cart.length === 0) {
      alert("Giỏ hàng trống")
      return
    }

    // 🆕 CRM — chặn NGAY Ở GIAO DIỆN, trước khi bắn lên server.
    //    Nhân viên nhận thông báo rõ ràng, không phải đợi server trả lỗi.
    if (hasDevice) {
      if (!phoneReady) {
        alert("Bán máy bắt buộc phải có SĐT khách hàng.")
        return
      }
      if (!customerName.trim()) {
        alert("Bán máy bắt buộc phải có TÊN khách hàng.")
        return
      }
      if (isNewCustomer && !birthdayAsked) {
        alert(
          'Hãy hỏi sinh nhật khách.\n\nNếu khách không cho, bấm nút "Khách từ chối" — đừng gõ ngày đại.'
        )
        return
      }
    }

    // 🆕 BÁN NỢ — panel đã chặn, đây là lớp chốt cuối trước khi bắn lên server
    if (debtPayload.blocked) {
      alert("Chưa đủ điều kiện bán nợ. Xem phần 'Hình thức thanh toán' màu đỏ.")
      return
    }

    if (paymentMethod === "MIXED") {
      if (totalPaid !== amountToPay) {
        // 🆕 so với SỐ KHÁCH TRẢ, không phải tổng đơn
        alert(
          `Chưa khớp! Khách trả: ${formatVND(amountToPay)}, đã nhập: ${formatVND(
            totalPaid
          )}`
        )
        return
      }
    }

    startTransition(async () => {
      const result = await createOrder({
        branchId,
        customerId: linkedCustomerId || undefined,
        customerPhone: customerPhone || undefined,
        customerName: customerName || undefined,
        customerBirthday: customerBirthday || undefined, // 🆕
        customerBirthdayRefused: birthdayRefused, // 🆕
        items: cart.map((c) => ({
          productId: c.productId,
          unitId: c.isAccessory ? null : c.id,
          qty: c.qty,
          price: c.salePrice,
          originalPrice: c.originalPrice,
          productName: c.productName,
          warrantyMonths: c.warrantyMonths,
        })),
        discount: 0,
        paymentMethod,
        cashAmount: paymentMethod === "MIXED" ? cashNum : undefined,
        transferAmount: paymentMethod === "MIXED" ? transferNum : undefined,

        // ═══ 🆕 CÔNG NỢ KHÁCH HÀNG ═══
        // Không bán nợ → không gửi field nào, server tự coi là trả đủ.
        ...(isDebtSale
          ? {
              paidAmount: debtPayload.paidAmount,
              dueDate: debtPayload.dueDate,
              debtType: debtPayload.debtType,
              financeCompany: debtPayload.financeCompany,
              debtNote: debtPayload.debtNote,
            }
          : {}),
      })
      if (result.error) {
        alert("Lỗi: " + result.error)
      } else {
        // 🆕 Nhắc nhân viên trước khi in hoá đơn — khách đang cầm máy đi
        if (result.debt && result.debt > 0) {
          alert(
            `✅ Đã tạo đơn ${result.orderCode}\n\n` +
              `💸 KHÁCH CÒN NỢ ${formatVND(result.debt)}\n` +
              `Nhắc khách mốc ngày trả nốt trước khi ra khỏi shop.`
          )
        }
        setCart([])
        setCustomerPhone("")
        setCustomerName("")
        setCustomerBirthday("") // 🆕
        setBirthdayRefused(false) // 🆕
        setLinkedCustomerId(null)
        setCashAmount("")
        setTransferAmount("")
        setPaymentMethod("CASH")
        setDebtPayload({ paidAmount: 0, blocked: false }) // 🆕
        setDebtKey((k) => k + 1) // 🆕 reset panel bán nợ
        router.push(`/orders/${result.orderId}/print`)
      }
    })
  }

  function handleSelectCustomer(c: { id: string; name: string; phone: string }) {
    setCustomerPhone(c.phone)
    setCustomerName(c.name)
    setLinkedCustomerId(c.id)
    setCustomerBirthday("") // khách cũ → không hỏi lại sinh nhật
    setBirthdayRefused(false)
    setShowCustomerSearch(false)
  }

  function handleCustomerCreated(c: {
    id: string
    name: string
    phone: string
  }) {
    setCustomerPhone(c.phone)
    setCustomerName(c.name)
    setLinkedCustomerId(c.id)
    setCustomerBirthday("")
    setBirthdayRefused(false)
    setShowAddCustomer(false)
    setShowCustomerSearch(false)
  }

  return (
    <div className="grid min-h-screen grid-cols-1 lg:grid-cols-5">
      {/* CỘT TRÁI */}
      <section className="col-span-3 border-r bg-secondary/30 p-6">
        <h1 className="mb-4 text-2xl font-bold">Bán hàng</h1>

        <form onSubmit={handleScanIMEI} className="mb-6 flex gap-2 relative">
          <div className="relative flex-1">
            <ScanLine
              className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              autoFocus
              value={imeiInput}
              onChange={(e) => {
                setImeiInput(e.target.value)
                setShowSearch(true)
              }}
              onFocus={() => setShowSearch(true)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setShowSearch(false)
              }}
              placeholder="Scan IMEI (15 số) hoặc gõ tên/SKU..."
              aria-label="IMEI hoặc tên sản phẩm"
              className="h-12 pl-10 font-mono text-base"
            />
            {showSearch &&
              imeiInput.length >= 2 &&
              !/^\d{15}$/.test(imeiInput) && (
                <ProductSearchDropdown
                  query={imeiInput}
                  branchId={branchId}
                  onSelectUnit={addUnitToCart}
                  onSelectAccessory={addAccessoryToCart}
                  onClose={() => setShowSearch(false)}
                />
              )}
          </div>
          <Button type="submit" size="lg">
            Thêm vào giỏ
          </Button>
        </form>

        <div>
          <h2 className="mb-3 text-sm font-semibold text-muted-foreground">
            Gợi ý nhanh
          </h2>
          <p className="text-sm text-muted-foreground">
            Gõ tên sản phẩm hoặc scan IMEI ở ô trên để tìm và thêm vào giỏ.
          </p>
        </div>
      </section>

      {/* CỘT PHẢI */}
      <aside className="col-span-2 flex flex-col bg-card overflow-y-auto">
        <div className="border-b p-4">
          <h2 className="text-lg font-bold">Giỏ hàng ({cart.length})</h2>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {cart.length === 0 ? (
            <p className="mt-8 text-center text-sm text-muted-foreground">
              Chưa có sản phẩm. Scan IMEI hoặc gõ tên để tìm.
            </p>
          ) : (
            <ul className="space-y-3">
              {cart.map((line, i) => (
                <li key={line.id} className="rounded-md border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1">
                      <p className="text-sm font-semibold">
                        {line.productName}
                        {line.isAccessory && (
                          <span className="ml-2 inline-flex items-center gap-0.5 rounded-full bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">
                            <Package className="h-2.5 w-2.5" /> Phụ kiện
                          </span>
                        )}
                      </p>
                      {line.isAccessory ? (
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Còn {line.maxStock} cái trong kho
                        </p>
                      ) : (
                        <>
                          <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                            IMEI: {formatIMEI(line.imei)}
                          </p>
                          {/* 🆕 TÌNH TRẠNG MÁY — nhân viên đọc thẳng cho khách */}
                          {line.condition && (
                            <p className="mt-1 rounded bg-secondary px-2 py-1 text-xs leading-snug text-foreground">
                              {line.condition}
                            </p>
                          )}
                        </>
                      )}

                      {/* GIÁ BÁN */}
                      <div className="mt-2">
                        <label className="text-[10px] uppercase text-muted-foreground">
                          Giá bán (sửa được)
                        </label>
                        <Input
                          type="number"
                          value={line.salePrice}
                          onChange={(e) =>
                            updateLinePrice(i, Number(e.target.value) || 0)
                          }
                          className="h-9 font-bold text-primary tabular"
                        />
                        {line.salePrice !== line.originalPrice && (
                          <p className="mt-1 text-[11px] text-amber-600">
                            Giá gốc: {formatVND(line.originalPrice)}
                            {line.salePrice < line.originalPrice
                              ? ` (giảm ${formatVND(line.originalPrice - line.salePrice)})`
                              : ` (tăng ${formatVND(line.salePrice - line.originalPrice)})`}
                          </p>
                        )}
                      </div>

                      {/* BẢO HÀNH — sửa được cho MỌI món */}
                      <div className="mt-2">
                        <label className="flex items-center gap-1 text-[10px] uppercase text-muted-foreground">
                          <ShieldCheck className="h-3 w-3" /> Bảo hành (tháng)
                        </label>
                        <div className="flex items-center gap-1">
                          <Input
                            type="number"
                            min={0}
                            value={line.warrantyMonths}
                            onChange={(e) =>
                              updateLineWarranty(i, Number(e.target.value) || 0)
                            }
                            className="h-8 w-16 tabular text-center"
                          />
                          <div className="flex gap-0.5">
                            {[3, 6, 12, 18, 24].map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => updateLineWarranty(i, m)}
                                className={`rounded px-1.5 py-1 text-[10px] font-medium transition ${
                                  line.warrantyMonths === m
                                    ? "bg-primary text-primary-foreground"
                                    : "bg-secondary hover:bg-secondary/70"
                                }`}
                              >
                                {m}
                              </button>
                            ))}
                          </div>
                        </div>
                        <p className="mt-0.5 text-[10px] text-muted-foreground">
                          {line.warrantyMonths > 0
                            ? `Hết hạn: ${warrantyEndDate(line.warrantyMonths)}`
                            : "Không bảo hành"}
                        </p>
                      </div>

                      {/* SỐ LƯỢNG — chỉ phụ kiện */}
                      {line.isAccessory && (
                        <div className="mt-2 flex items-center gap-2">
                          <span className="text-[10px] uppercase text-muted-foreground">
                            Số lượng
                          </span>
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => updateLineQty(i, -1)}
                            >
                              <Minus className="h-3 w-3" />
                            </Button>
                            <span className="w-10 text-center text-sm font-bold tabular">
                              {line.qty}
                            </span>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => updateLineQty(i, 1)}
                            >
                              <Plus className="h-3 w-3" />
                            </Button>
                          </div>
                          <span className="ml-auto text-sm font-bold text-primary tabular">
                            = {formatVND(line.salePrice * line.qty)}
                          </span>
                        </div>
                      )}
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() =>
                        setCart((c) => c.filter((_, idx) => idx !== i))
                      }
                      aria-label="Xoá khỏi giỏ"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>

                  {!line.isAccessory && (
                    <div className="mt-3">
                      {/* 🆕 condition = chữ tự do (ưu tiên) · qualityGrade = dự phòng máy cũ */}
                      <BaTotScore
                        compact
                        condition={line.condition}
                        qualityGrade={line.qualityGrade}
                        priceDiff={line.priceDiff}
                        warrantyMonths={line.warrantyMonths}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* ===================== KHÁCH HÀNG ===================== */}
        <div
          className={`border-t p-4 ${
            hasDevice && (!phoneReady || !customerName.trim())
              ? "bg-red-50/60"
              : ""
          }`}
        >
          <p className="mb-2 flex items-center gap-1 text-xs font-semibold uppercase text-muted-foreground">
            <User className="h-3 w-3" /> Khách hàng
            {hasDevice && (
              <span className="ml-1 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                BẮT BUỘC — có bán máy
              </span>
            )}
          </p>

          <div className="space-y-2">
            {/* SĐT */}
            <div className="relative">
              <label
                htmlFor="cust-phone"
                className="text-xs text-muted-foreground"
              >
                SĐT khách {hasDevice && <span className="text-red-600">*</span>}
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Input
                    id="cust-phone"
                    value={customerPhone}
                    onChange={(e) => {
                      setCustomerPhone(e.target.value)
                      setShowCustomerSearch(true)
                      setLinkedCustomerId(null)
                    }}
                    onFocus={() => setShowCustomerSearch(true)}
                    placeholder="09xxxxxxxx"
                    inputMode="tel"
                    className="font-mono"
                  />
                  {showCustomerSearch && (
                    <CustomerSearchDropdown
                      query={customerPhone}
                      onSelect={handleSelectCustomer}
                      onClose={() => setShowCustomerSearch(false)}
                    />
                  )}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => setShowAddCustomer(true)}
                  title="Thêm khách hàng mới (form đầy đủ)"
                >
                  <UserPlus className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {/* TÊN */}
            <div>
              <label
                htmlFor="cust-name"
                className="text-xs text-muted-foreground"
              >
                Tên khách {hasDevice && <span className="text-red-600">*</span>}
              </label>
              <Input
                id="cust-name"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Nguyễn Văn A"
              />
            </div>

            {/* 🎂 SINH NHẬT — chỉ hỏi KHÁCH MỚI */}
            {isNewCustomer && (
              <div className="rounded-md border border-amber-200 bg-amber-50/70 p-2.5">
                <label className="flex items-center gap-1 text-xs font-semibold text-amber-900">
                  <Cake className="h-3 w-3" /> Sinh nhật khách{" "}
                  {hasDevice && <span className="text-red-600">*</span>}
                </label>

                <div className="mt-1 flex gap-1.5">
                  <Input
                    type="date"
                    value={customerBirthday}
                    disabled={birthdayRefused}
                    onChange={(e) => {
                      setCustomerBirthday(e.target.value)
                      if (e.target.value) setBirthdayRefused(false)
                    }}
                    className="h-9 flex-1 bg-background text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant={birthdayRefused ? "default" : "outline"}
                    className="h-9 shrink-0 gap-1 px-2 text-[11px]"
                    onClick={() => {
                      const next = !birthdayRefused
                      setBirthdayRefused(next)
                      if (next) setCustomerBirthday("")
                    }}
                  >
                    {birthdayRefused ? (
                      <>
                        <Check className="h-3 w-3" /> Đã hỏi
                      </>
                    ) : (
                      <>
                        <Ban className="h-3 w-3" /> Khách từ chối
                      </>
                    )}
                  </Button>
                </div>

                <p className="mt-1 text-[10px] leading-tight text-amber-800">
                  {birthdayRefused
                    ? "✓ Đã ghi nhận — bạn vẫn được đủ điểm vì đã HỎI."
                    : "Hỏi khách 1 câu. Không cho thì bấm nút bên cạnh — ĐỪNG gõ ngày đại."}
                </p>
              </div>
            )}

            {linkedCustomerId && (
              <p className="flex items-center gap-1 text-xs text-green-600">
                <Check className="h-3 w-3" /> Đã liên kết khách cũ — không tạo
                trùng
              </p>
            )}
          </div>
        </div>

        {/* ═══════════════ 🆕 HÌNH THỨC: TRẢ ĐỦ HAY BÁN NỢ ═══════════════
         * Đặt TRƯỚC phương thức thanh toán, vì phải biết KHÁCH TRẢ BAO NHIÊU
         * rồi mới chia được số đó ra tiền mặt / chuyển khoản.
         * ══════════════════════════════════════════════════════════════ */}
        {cart.length > 0 && (
          <div className="border-t p-4">
            <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">
              Hình thức thanh toán
            </p>
            <CreditSalePanel
              key={debtKey}
              total={total}
              customerId={linkedCustomerId}
              customerName={customerName}
              onChange={setDebtPayload}
            />
          </div>
        )}

        {/* THANH TOÁN */}
        <div className="border-t p-4">
          <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">
            {isDebtSale
              ? `Khách trả trước ${formatVND(amountToPay)} bằng gì?` /* 🆕 */
              : "Thanh toán"}
          </p>
          <div className="grid grid-cols-4 gap-2">
            {[
              { k: "CASH" as const, label: "Tiền mặt", icon: Banknote },
              { k: "TRANSFER" as const, label: "QR", icon: QrCode },
              { k: "CARD" as const, label: "Thẻ", icon: CreditCard },
              {
                k: "MIXED" as const,
                label: "Hỗn hợp",
                icon: SplitSquareHorizontal,
              },
            ].map(({ k, label, icon: Icon }) => (
              <Button
                key={k}
                variant={paymentMethod === k ? "default" : "outline"}
                onClick={() => handleChangePayment(k)}
                className="flex-col h-16 gap-1 px-1"
              >
                <Icon className="h-4 w-4" />
                <span className="text-xs">{label}</span>
              </Button>
            ))}
          </div>

          {paymentMethod === "MIXED" && (
            <div className="mt-3 space-y-2 rounded-md border-2 border-primary/30 bg-primary/5 p-3">
              <p className="flex items-center gap-1 text-xs font-semibold text-primary">
                <SplitSquareHorizontal className="h-3 w-3" /> Chia{" "}
                {formatVND(amountToPay)} {/* 🆕 */}
              </p>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Banknote className="h-3 w-3" /> Tiền mặt
                  </label>
                  <Input
                    type="number"
                    value={cashAmount}
                    onChange={(e) => handleCashChange(e.target.value)}
                    placeholder="0"
                    className="tabular"
                  />
                </div>
                <div>
                  <label className="flex items-center gap-1 text-xs text-muted-foreground">
                    <QrCode className="h-3 w-3" /> Chuyển khoản
                  </label>
                  <Input
                    type="number"
                    value={transferAmount}
                    onChange={(e) => handleTransferChange(e.target.value)}
                    placeholder="0"
                    className="tabular"
                  />
                </div>
              </div>

              <div
                className={`rounded-md px-2 py-1 text-xs font-medium ${
                  remaining === 0
                    ? "bg-green-100 text-green-700"
                    : remaining > 0
                    ? "bg-amber-100 text-amber-700"
                    : "bg-red-100 text-red-700"
                }`}
              >
                {remaining === 0
                  ? "✓ Khớp: đã nhập đủ số tiền"
                  : remaining > 0
                  ? `⚠️ Còn thiếu ${formatVND(remaining)}`
                  : `❌ Thừa ${formatVND(-remaining)} — cần giảm bớt`}
              </div>
            </div>
          )}
        </div>

        {/* TỔNG + CTA */}
        <div className="border-t bg-secondary/40 p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-sm font-medium">Tổng cộng</span>
            <span className="text-2xl font-bold text-primary tabular">
              {formatVND(total)}
            </span>
          </div>

          {/* 🆕 Bán nợ → nhắc lại số tiền khách còn nợ ngay trên nút bấm */}
          {isDebtSale && total - debtPayload.paidAmount > 0 && (
            <div className="mb-3 flex items-center justify-between rounded-md bg-red-100 px-2 py-1.5">
              <span className="text-xs font-semibold text-red-700">
                {debtPayload.debtType === "FINANCE"
                  ? "CTY TÀI CHÍNH TRẢ"
                  : "KHÁCH CÒN NỢ"}
              </span>
              <span className="text-sm font-bold text-red-700 tabular">
                {formatVND(total - debtPayload.paidAmount)}
              </span>
            </div>
          )}

          {/* 🆕 Nhắc nhân viên NGAY, không đợi bấm nút mới báo lỗi */}
          {hasDevice && (!phoneReady || !customerName.trim() || (isNewCustomer && !birthdayAsked)) && (
            <p className="mb-2 rounded-md bg-red-100 px-2 py-1.5 text-xs font-medium text-red-700">
              ⚠️ Có bán máy — cần:{" "}
              {[
                !phoneReady && "SĐT",
                !customerName.trim() && "Tên khách",
                isNewCustomer && !birthdayAsked && "Sinh nhật",
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}

          <Button
            size="lg"
            className="w-full"
            onClick={handleCheckout}
            disabled={
              cart.length === 0 ||
              isPending ||
              debtPayload.blocked || // 🆕 CHỐT CHẶN BÁN NỢ
              (paymentMethod === "MIXED" && remaining !== 0)
            }
          >
            {isPending ? "Đang xử lý..." : "Thanh toán & In hoá đơn"}
          </Button>
        </div>
      </aside>

      {showAddCustomer && (
        <QuickAddCustomerModal
          defaultPhone={customerPhone}
          onCreated={handleCustomerCreated}
          onClose={() => setShowAddCustomer(false)}
        />
      )}
    </div>
  )
}