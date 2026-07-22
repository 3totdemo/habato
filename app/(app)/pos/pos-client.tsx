"use client"

import { findUnitByIMEI } from "@/actions/product"
import { findUnitForWarranty } from "@/actions/warranty"
import { createOrder } from "@/actions/order"
import { useTransition, useState } from "react"
import { useRouter } from "next/navigation"
import { InvoiceKindPicker, type InvoiceKind } from "@/components/shared/invoice-kind-picker"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { BaTotScore } from "@/components/shared/ba-tot-score"
import { ProductSearchDropdown } from "@/components/shared/product-search-dropdown"
import { BarcodeScanner } from "@/components/shared/barcode-scanner"
import { CustomerSearchDropdown } from "@/components/shared/customer-search-dropdown"
import { QuickAddCustomerModal } from "@/components/shared/quick-add-customer-modal"
import { ProfileGapFiller } from "@/components/shared/customer-profile-gap"
import CreditSalePanel, { type DebtPayload } from "./credit-sale-panel" // 🆕 BÁN NỢ
import { PointsPanel, type PointUsage } from "./points-panel" // 🆕 TÍCH ĐIỂM
import { ReservationBanner, type AppliedRes } from "./reservation-banner" // 🆕 ĐƠN ĐẶT
import { checkUnitHeld } from "@/actions/reservation"
import { TradeInPanel, type TradeInPayload } from "./trade-in-panel" // 🆕 THU CŨ
import { formatVND, formatIMEI, cn } from "@/lib/utils"
import {
  ScanLine,
  Trash2,
  User,
  UserPlus,
  CreditCard,
  Banknote,
  QrCode,
  Camera,
  SplitSquareHorizontal,
  Check,
  Package,
  Minus,
  Plus,
  ShieldCheck,
  Cake,
  Ban,
  AlertTriangle,
} from "lucide-react"

/**
 * 🔄 CẬP NHẬT 14/07/2026 — GỠ BỎ HOÀN TOÀN A/B/C
 *    Giỏ hàng không còn mang `qualityGrade`. Chỉ còn `condition` — chữ tự do
 *    do người nhập chọn từ 6 nút ("Zin All · HT 98-99%", "Đã thay pin"...).
 *    <BaTotScore> cũng đã bỏ prop qualityGrade tương ứng.
 */

type CartLine = {
  id: string
  productId: string
  imei: string
  productName: string
  color: string
  salePrice: number
  originalPrice: number
  condition: string | null // tình trạng chữ tự do — nguồn sự thật DUY NHẤT
  priceDiff: number | null
  warrantyMonths: number
  qty: number
  isAccessory: boolean
  maxStock: number
}

type PaymentMethod = "CASH" | "TRANSFER" | "CARD" | "MIXED"

export function POSClient({
  branchId,
  products = [],
}: {
  branchId: string
  /** 🆕 Model có IMEI — dùng khi thu cũ đổi mới */
  products?: { id: string; name: string; sku: string; hasImei: boolean }[]
}) {
  const [cart, setCart] = useState<CartLine[]>([])
  const [imeiInput, setImeiInput] = useState("")
  const [customerPhone, setCustomerPhone] = useState("")
  const [customerName, setCustomerName] = useState("")
  const [customerBirthday, setCustomerBirthday] = useState("")
  // Bắt buộc chọn — KHÔNG đặt mặc định.
  const [invoiceKind, setInvoiceKind] = useState<InvoiceKind | null>(null)
  // 🆕 Đơn Bảo hành/Sửa chữa: máy khách mang tới (KHÔNG vào giỏ)
  const [serviceImei, setServiceImei] = useState("")
  const [serviceIssue, setServiceIssue] = useState("")
  const [serviceInfo, setServiceInfo] = useState<any>(null)
  const [serviceChecking, setServiceChecking] = useState(false)
  // 🆕 Hồ sơ khách CŨ — POS trước đây chỉ hỏi sinh nhật khách MỚI.
  //    Khách cũ hồ sơ 30% thì không ai hỏi gì. Data thiếu mãi mãi thiếu.
  const [linkedProfile, setLinkedProfile] = useState<{
    score: number
    missing: string[]
  } | null>(null)
  const [birthdayRefused, setBirthdayRefused] = useState(false)
  const [showCustomerSearch, setShowCustomerSearch] = useState(false)
  const [linkedCustomerId, setLinkedCustomerId] = useState<string | null>(null)
  const [showAddCustomer, setShowAddCustomer] = useState(false)
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CASH")
  const [showSearch, setShowSearch] = useState(false)
  const [showScanner, setShowScanner] = useState(false)

  const [cashAmount, setCashAmount] = useState("")
  const [transferAmount, setTransferAmount] = useState("")

  const grossTotal = cart.reduce((s, l) => s + l.salePrice * l.qty, 0)

  /* 🆕 TÍCH ĐIỂM — tách tiền MÁY và PHỤ KIỆN vì hai bên hưởng 2 tỷ lệ khác
   * nhau (máy 300k/điểm · phụ kiện 100k/điểm) và trần đổi cũng khác nhau. */
  const deviceAmount = cart
    .filter((l) => !l.isAccessory)
    .reduce((s, l) => s + l.salePrice * l.qty, 0)
  const serviceAmount = cart
    .filter((l) => l.isAccessory)
    .reduce((s, l) => s + l.salePrice * l.qty, 0)

  const [pointUse, setPointUse] = useState<PointUsage>({ points: 0, value: 0 })
  // 🆕 SĐT người giới thiệu — chỉ ghi nhận được MỘT LẦN cho mỗi khách
  const [referrerPhone, setReferrerPhone] = useState("")
  // 🆕 Đơn đặt trước được chọn để trừ cọc vào hoá đơn này
  const [appliedRes, setAppliedRes] = useState<AppliedRes>(null)
  /* 🆕 Máy sắp bán đang được GIỮ cho khách khác — cảnh báo trước khi lỡ tay.
   * Đây là tình huống mất khách kinh điển: khách A cọc 2 triệu giữ máy,
   * hôm sau nhân viên khác bán mất, khách A đến thì không còn gì. */
  const [heldWarn, setHeldWarn] = useState<any>(null)
  // 🆕 Máy cũ khách đưa để đổi máy mới — trừ vào tiền phải trả
  const [tradeIn, setTradeIn] = useState<TradeInPayload>(null)

  // Tiền khách phải trả SAU khi trừ điểm
  /* Tiền hàng sau khi trừ điểm — đây là DOANH THU, không trừ cọc */
  const total = Math.max(0, grossTotal - pointUse.value)

  /* 🆕 Tiền khách phải đưa HÔM NAY = tiền hàng − cọc đã đưa trước đó.
   * Cọc KHÔNG làm giảm doanh thu, chỉ là một hình thức đã thanh toán. */
  const depositUse = Math.min(appliedRes?.deposit ?? 0, total)
  /* 🆕 Máy cũ trừ vào tiền phải trả — KHÔNG trừ vào doanh thu */
  const tradeInUse = Math.min(tradeIn?.quotedPrice ?? 0, total - depositUse)
  /* 🆕 Máy cũ ĐẮT HƠN đơn hàng → shop TRẢ LẠI khách phần dư.
   * Trước đây phần này bị cắt mất, tiền của khách biến mất khỏi hệ thống. */
  const cashBack = Math.max(0, (tradeIn?.quotedPrice ?? 0) - (total - depositUse))
  const payNow = Math.max(0, total - depositUse - tradeInUse)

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
  /* 🆕 Số tiền thu ở quầy phải bám TIỀN PHẢI TRẢ (đã trừ cọc + máy cũ),
   * không phải tổng tiền hàng — nếu không thì ô tiền mặt/CK bắt gõ thừa. */
  const amountToPay = isDebtSale ? debtPayload.paidAmount : payNow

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
    condition?: string | null // tình trạng chữ tự do
  }) {
    if (cart.some((c) => !c.isAccessory && c.imei === unit.imei)) {
      alert("IMEI đã có trong giỏ")
      return
    }

    /* 🆕 MÁY NÀY CÓ ĐANG GIỮ CHO AI KHÔNG?
     * Cảnh báo CHỨ KHÔNG CHẶN — có lúc chủ shop cần quyết định bán (khách cọc
     * mất hút, khách trước mặt trả cao hơn). Nhưng phải BIẾT mình đang làm gì. */
    checkUnitHeld(unit.id).then((held: any) => {
      if (!held) return
      // Chính khách đang mua đã áp cọc đơn này → không phải cảnh báo
      if (appliedRes && held.code === appliedRes.code) return
      setHeldWarn({ ...held, imei: unit.imei, productName: unit.productName })
    })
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
        condition: unit.condition ?? null,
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
    return d.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })
  }
 async function checkServiceImei(raw: string) {
    // 🆕 Nhận cả IMEI (điện thoại) lẫn SERIAL (iPad Wi-Fi/MacBook/Watch)
    const s = String(raw || "").trim()
    const compact = s.replace(/[\s-]/g, "")
    const isImeiShape = /^\d{15}$/.test(compact)
    const ident = isImeiShape ? compact : s.toUpperCase().replace(/[^A-Z0-9]/g, "")
    // Chưa đủ để tra: IMEI cần đủ 15 số · Serial cần ≥ 6 ký tự
    if (!(isImeiShape || ident.length >= 6)) {
      setServiceInfo(null)
      return
    }
    setServiceChecking(true)
    const res = await findUnitForWarranty(ident)
    setServiceInfo(res)
    setServiceChecking(false)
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
      condition: u.condition, // mang tình trạng thật vào giỏ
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
        invoiceKind: invoiceKind!,
        customerId: linkedCustomerId || undefined,
        customerPhone: customerPhone || undefined,
        customerName: customerName || undefined,
        customerBirthday: customerBirthday || undefined, // 🆕
        customerBirthdayRefused: birthdayRefused, // 🆕
        // 🆕 Đơn Bảo hành/Sửa chữa: máy khách mang tới
        serviceImei:
          invoiceKind === "WARRANTY" || invoiceKind === "REPAIR"
            ? serviceImei || undefined
            : undefined,
        serviceIssue:
          invoiceKind === "WARRANTY" || invoiceKind === "REPAIR"
            ? serviceIssue || undefined
            : undefined,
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
        pointsUsed: pointUse.points || undefined, // 🆕 điểm khách dùng
        pointsValue: pointUse.value || undefined, // 🆕 quy ra tiền
        referrerPhone: referrerPhone.trim() || undefined, // 🆕 ai giới thiệu
        reservationId: appliedRes?.id || undefined, // 🆕 trừ cọc đơn đặt
        tradeIn: tradeIn || undefined, // 🆕 máy cũ đổi mới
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
        setLinkedProfile(null)
        setInvoiceKind(null)
        setServiceImei("") // 🆕
        setServiceIssue("") // 🆕
        setServiceInfo(null)
        setBirthdayRefused(false) // 🆕
        setLinkedCustomerId(null)
        setPointUse({ points: 0, value: 0 }) // 🆕 reset điểm sau khi bán xong
        setReferrerPhone("")
        setAppliedRes(null) // 🆕
        setTradeIn(null) // 🆕
        setCashAmount("")
        setTransferAmount("")
        setPaymentMethod("CASH")
        setDebtPayload({ paidAmount: 0, blocked: false }) // 🆕
        setDebtKey((k) => k + 1) // 🆕 reset panel bán nợ
        router.push(`/orders/${result.orderId}/print`)
      }
    })
  }

  function handleSelectCustomer(c: any) {
    setCustomerPhone(c.phone)
    setCustomerName(c.name)
    setLinkedCustomerId(c.id)
    setCustomerBirthday("")
    setBirthdayRefused(false)
    setShowCustomerSearch(false)

    // 🆕 Hồ sơ khách này thiếu gì? Trọng số: tên 25 · sinh nhật 20 · địa chỉ 15 · Zalo 6
    const missing: string[] = []
    if (!c.name?.trim()) missing.push("Tên")
    if (!c.birthday && !c.birthdayRefused) missing.push("Sinh nhật")
    if (!c.address?.trim()) missing.push("Địa chỉ")
    if (!c.facebook?.trim()) missing.push("Zalo/Facebook")

    setLinkedProfile(
      (c.profileScore ?? 0) < 80 && missing.length > 0
        ? { score: c.profileScore ?? 0, missing }
        : null
    )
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
      {/* ═══ 🆕 CẢNH BÁO MÁY ĐANG GIỮ CHO KHÁCH KHÁC ═══
          Hiện đè lên màn hình, buộc nhân viên đọc và quyết định.
          KHÔNG chặn cứng — chủ shop vẫn có quyền bán, nhưng phải biết. */}
      {heldWarn && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-background p-5 shadow-2xl">
            <div className="mb-3 flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-amber-600" />
              <div>
                <p className="text-lg font-bold text-amber-900">
                  Máy này đang GIỮ cho khách khác
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Bán ra thì khách đã cọc sẽ đến mà không còn máy.
                </p>
              </div>
            </div>

            <div className="rounded-lg border-2 border-amber-300 bg-amber-50 p-3 text-sm">
              <p className="font-semibold">{heldWarn.productName}</p>
              <p className="font-mono text-xs text-muted-foreground">
                {heldWarn.imei}
              </p>
              <div className="mt-2 space-y-0.5 text-[13px]">
                <p>
                  Giữ cho: <b>{heldWarn.customerName}</b> · {heldWarn.customerPhone}
                </p>
                <p>
                  Đơn đặt: <b className="font-mono">{heldWarn.code}</b>
                </p>
                <p className="text-violet-800">
                  Đã cọc: <b>{formatVND(heldWarn.depositLeft)}</b>
                </p>
                {heldWarn.holdUntil && (
                  <p>
                    Giữ tới:{" "}
                    <b>
                      {new Date(heldWarn.holdUntil).toLocaleDateString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })}
                    </b>
                  </p>
                )}
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-2 sm:flex-row-reverse">
              <Button
                variant="outline"
                className="flex-1 border-amber-500 text-amber-800"
                onClick={() => setHeldWarn(null)}
              >
                Vẫn bán cho khách này
              </Button>
              <Button
                className="flex-1"
                onClick={() => {
                  setCart((prev) =>
                    prev.filter((c) => c.imei !== heldWarn.imei)
                  )
                  setHeldWarn(null)
                }}
              >
                Bỏ máy khỏi giỏ
              </Button>
            </div>
            <p className="mt-2 text-center text-[11px] text-muted-foreground">
              Nếu vẫn bán, nhớ gọi báo khách đã cọc và hoàn tiền cho họ.
            </p>
          </div>
        </div>
      )}

      {/* CỘT TRÁI */}
      <section className="lg:col-span-3 lg:border-r bg-secondary/30 p-4 lg:p-6">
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
          <Button
            type="button"
            size="lg"
            variant="outline"
            onClick={() => setShowScanner(true)}
            aria-label="Quét mã IMEI bằng camera"
            className="px-3"
          >
            <Camera className="h-5 w-5" />
          </Button>
          <Button type="submit" size="lg">
            Thêm vào giỏ
          </Button>
        </form>

        {showScanner && (
          <BarcodeScanner
            onDetected={(code) => {
              setImeiInput(code.trim())
              setShowScanner(false)
              setShowSearch(true)
            }}
            onClose={() => setShowScanner(false)}
          />
        )}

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
      <aside className="col-span-2 flex flex-col bg-card lg:overflow-y-auto">
        <div className="border-b p-4">
          <h2 className="text-lg font-bold">Giỏ hàng ({cart.length})</h2>
        </div>

        <div className="lg:flex-1 lg:overflow-y-auto p-4">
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
                          {/* TÌNH TRẠNG MÁY — nhân viên đọc thẳng cho khách */}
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
                      {/* condition = nguồn sự thật duy nhất (A/B/C đã bị gỡ bỏ) */}
                      <BaTotScore
                        compact
                        condition={line.condition}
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
          <div className="mb-3">
            <InvoiceKindPicker value={invoiceKind} onChange={setInvoiceKind} />
          </div>
          {/* 🆕 Đơn Bảo hành/Sửa chữa: máy khách mang tới */}
          {(invoiceKind === "WARRANTY" || invoiceKind === "REPAIR") && (
            <div className="mb-3 space-y-2 rounded-md border border-primary/30 bg-primary/5 p-3">
              <p className="flex items-center gap-1 text-xs font-semibold text-primary">
                <ShieldCheck className="h-3 w-3" /> Máy khách mang tới
              </p>
              <div>
               <label className="text-xs text-muted-foreground">
                  IMEI / Serial máy cần xử lý
                </label>
                <Input
                  value={serviceImei}
                  onChange={(e) => {
                    setServiceImei(e.target.value)
                    checkServiceImei(e.target.value)
                  }}
                  placeholder="Scan/nhập IMEI hoặc Serial máy đã bán"
                  className="font-mono"
                /> 
              </div>
              {serviceChecking && (
                <p className="text-[11px] text-muted-foreground">Đang tra máy…</p>
              )}
              {serviceInfo?.error && (
                <p className="text-[11px] font-medium text-red-600">
                  ⚠️ {serviceInfo.error}
                </p>
              )}
              {serviceInfo?.success && (
                <div
                  className={`rounded-md px-2 py-1.5 text-[11px] ${
                    serviceInfo.unit.isExpired
                      ? "bg-red-50 text-red-700"
                      : "bg-emerald-50 text-emerald-700"
                  }`}
                >
                  <p className="font-semibold">{serviceInfo.unit.productName}</p>
                  <p>
                    {serviceInfo.unit.isExpired
                      ? `HẾT bảo hành${
                          serviceInfo.unit.expiryDate
                            ? ` (từ ${new Date(
                                serviceInfo.unit.expiryDate
                              ).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })})`
                            : ""
                        }`
                      : serviceInfo.unit.expiryDate
                      ? `Còn bảo hành đến ${new Date(
                          serviceInfo.unit.expiryDate
                        ).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`
                      : "Không rõ hạn bảo hành"}
                    {serviceInfo.unit.history?.length > 0 &&
                      ` · đã ${serviceInfo.unit.history.length} lần vào xưởng`}
                  </p>
                </div>
              )}

              <div>
                <label className="text-xs text-muted-foreground">
                  Mô tả lỗi khách báo
                </label>
                <Input
                  value={serviceIssue}
                  onChange={(e) => setServiceIssue(e.target.value)}
                  placeholder="VD: màn sọc, sập nguồn, chai pin..."
                />
              </div>
              <p className="text-[10px] leading-tight text-muted-foreground">
                Máy này KHÔNG bỏ vào giỏ. Giỏ chỉ chứa linh kiện thay + công sửa (nếu có).
                Nhập IMEI để tự tạo phiếu bảo hành gắn với đơn.
              </p>
            </div>
          )}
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

            {/* 🆕 ĐƠN ĐẶT TRƯỚC — nhận diện theo SĐT, GỢI Ý chứ không tự áp */}
            <ReservationBanner
              phone={customerPhone}
              value={appliedRes}
              onChange={setAppliedRes}
            />

            {/* 🆕 AI GIỚI THIỆU — chỉ hỏi KHÁCH MỚI.
                Người được giới thiệu KHÔNG được thưởng, nên họ không có lý do
                tự khai. Nhân viên PHẢI hỏi — thành thói quen như hỏi tên. */}
            {isNewCustomer && (
              <div className="rounded-lg border-2 border-dashed border-amber-300 bg-amber-50/50 p-2.5">
                <label className="text-xs font-semibold text-amber-900">
                  🤝 Ai giới thiệu anh/chị tới ạ?
                </label>
                <Input
                  value={referrerPhone}
                  onChange={(e) =>
                    setReferrerPhone(e.target.value.replace(/[^0-9]/g, ""))
                  }
                  placeholder="SĐT người giới thiệu — bỏ trống nếu không có"
                  inputMode="numeric"
                  className="mt-1"
                />
                <p className="mt-1 text-[11px] text-amber-800">
                  Người giới thiệu được cộng điểm bằng đúng điểm phần máy của
                  đơn này (tối đa 50 điểm), về sau 7 ngày.
                </p>
              </div>
            )}

            {/* 🆕 KHÁCH CŨ HỒ SƠ THIẾU — bổ sung ngay tại quầy */}
            {linkedCustomerId && linkedProfile && (
              <ProfileGapFiller
                customerId={linkedCustomerId}
                profileScore={linkedProfile.score}
                missing={linkedProfile.missing}
                compact
                onSaved={(s) => {
                  if (s >= 80) setLinkedProfile(null)
                }}
              />
            )}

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
        {/* 🆕 ĐIỂM THƯỞNG — hiện NGAY khi chọn được khách, KHÔNG chờ có hàng
            trong giỏ. Khách bước vào là hỏi "tôi còn bao nhiêu điểm" — nhân
            viên phải trả lời được ngay, trước cả khi bắt đầu chọn máy. */}
        {linkedCustomerId && (
          <PointsPanel
            customerId={linkedCustomerId}
            deviceAmount={deviceAmount}
            serviceAmount={serviceAmount}
            value={pointUse}
            onChange={setPointUse}
          />
        )}

        {/* 🆕 THU CŨ ĐỔI MỚI — chỉ hiện khi có hàng và đã có khách */}
        {cart.length > 0 && (customerPhone.replace(/\D/g, "").length >= 9) && (
          <TradeInPanel
            products={products}
            value={tradeIn}
            onChange={setTradeIn}
          />
        )}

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
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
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
        <div
          className="sticky bottom-0 z-10 border-t bg-secondary/40 p-4 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] lg:static lg:shadow-none"
          style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
        >
          {pointUse.value > 0 && (
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="text-muted-foreground">
                Tiền hàng {formatVND(grossTotal)} · dùng {pointUse.points} điểm
              </span>
              <span className="font-semibold text-emerald-700">
                − {formatVND(pointUse.value)}
              </span>
            </div>
          )}

          <div className="mb-1 flex items-center justify-between">
            <span className="text-sm font-medium">
              {depositUse > 0 ? "Tiền hàng" : "Tổng cộng"}
            </span>
            <span
              className={
                depositUse > 0
                  ? "text-lg font-semibold tabular"
                  : "text-2xl font-bold text-primary tabular"
              }
            >
              {formatVND(total)}
            </span>
          </div>

          {/* 🆕 Cọc và MÁY CŨ — chỉ trừ vào TIỀN PHẢI THU, KHÔNG giảm doanh thu */}
          {depositUse > 0 && (
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="text-violet-700">
                Đã cọc trước · đơn {appliedRes?.code}
              </span>
              <span className="font-semibold text-violet-700">
                − {formatVND(depositUse)}
              </span>
            </div>
          )}
          {tradeInUse > 0 && (
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="text-teal-700">
                Máy cũ · {tradeIn?.deviceName}
              </span>
              <span className="font-semibold text-teal-700">
                − {formatVND(tradeInUse)}
              </span>
            </div>
          )}

          {/* 🆕 MÁY CŨ ĐẮT HƠN ĐƠN → SHOP TRẢ LẠI KHÁCH */}
          {cashBack > 0 ? (
            <div className="mb-3 rounded-lg border-2 border-orange-400 bg-orange-50 p-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-orange-900">
                  SHOP TRẢ LẠI KHÁCH
                </span>
                <span className="text-2xl font-bold tabular text-orange-700">
                  {formatVND(cashBack)}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-orange-800">
                Máy cũ đắt hơn đơn hàng — nhớ đưa lại tiền cho khách trước khi
                bấm thanh toán.
              </p>
              <div className="mt-2 flex gap-2">
                {(
                  [
                    ["CASH", "Trả tiền mặt"],
                    ["TRANSFER", "Chuyển khoản"],
                  ] as const
                ).map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() =>
                      setTradeIn((prev) =>
                        prev ? { ...prev, cashBackMethod: v } : prev
                      )
                    }
                    className={cn(
                      "h-10 flex-1 rounded-md border-2 text-xs font-semibold",
                      (tradeIn?.cashBackMethod ?? "CASH") === v
                        ? "border-orange-500 bg-orange-500 text-white"
                        : "border-orange-200 bg-white text-orange-900"
                    )}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
          ) : depositUse + tradeInUse > 0 ? (
            <div className="mb-3 flex items-center justify-between border-t pt-2">
              <span className="text-sm font-medium">Khách phải trả</span>
              <span className="text-2xl font-bold text-primary tabular">
                {formatVND(payNow)}
              </span>
            </div>
          ) : (
            <div className="mb-2" />
          )}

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
          {hasDevice &&
            (!phoneReady ||
              !customerName.trim() ||
              (isNewCustomer && !birthdayAsked)) && (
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
              !invoiceKind ||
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