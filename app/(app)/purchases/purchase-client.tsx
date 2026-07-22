"use client"

import { useState, useTransition, useMemo, useEffect } from "react"
import { NewProductModal } from "./new-product-modal"
import { NewSupplierModal } from "./new-supplier-modal"
import { SumBox } from "./sum-box"

import { useRouter, useSearchParams } from "next/navigation"
import {
  createPurchase,
  getLastPurchasePrice,
  quickCreateProduct,
  quickCreateSupplier,
  getCategoriesForSelect,
} from "@/actions/purchase"
import { formatVND, formatNumber, parseVND, formatDate } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import Link from "next/link"
import { DateRangeFilter } from "@/components/shared/date-range-filter"
import { matchWords } from "@/lib/search"
import { SearchableSelect } from "@/components/shared/searchable-select"
import { BarcodeScanner } from "@/components/shared/barcode-scanner"
import {
  MobileList,
  MobileCard,
  FilterSheet,
  SheetGroup,
} from "@/components/shared/mobile-ui"
import {
  DuplicateNameWarning,
  type DuplicateProduct,
} from "@/components/shared/duplicate-name-warning"
import {
  PackagePlus,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Truck,
  Clock,
  X,
  Copy,
  ClipboardPaste,
  Smartphone,
  Undo2,
  ChevronLeft,
  ChevronRight,
  Camera,
  SlidersHorizontal,
  Search,
  ChevronDown,
} from "lucide-react"

/* ==========================================================================
 * 🆕 TÌNH TRẠNG MÁY — NÚT CHỌN NHANH
 * ==========================================================================
 *
 * VÌ SAO CÓ KHỐI NÀY:
 *   Trước đây ô "Tình trạng máy" chỉ có PLACEHOLDER ("VD: Máy đẹp 99%...").
 *   Placeholder là chữ GỢI Ý — KHÔNG BAO GIỜ được lưu vào DB.
 *   Nhân viên bận, không gõ → condition = null → bảng kho rơi về qualityGrade
 *   (mặc định = A) → mọi máy đều hiện "Loại A" = HÀNG NGUYÊN SEAL.
 *   Shop 3 Tốt bán chủ yếu MÁY QUA SỬ DỤNG → thông tin này SAI BẢN CHẤT.
 *
 * VÌ SAO KHÔNG CHỈ ĐẶT defaultValue MÀ PHẢI CÓ NÚT:
 *   Nếu chỉ điền sẵn 1 dòng chữ, nhân viên sẽ để nguyên cho MỌI máy —
 *   kể cả máy đã thay pin, máy trầy. Ba tháng sau khách khiếu nại:
 *   "Phiếu ghi zin all, sao máy thay pin?" → shop không có gì để cãi.
 *   Có 6 nút trước mắt → nhân viên bấm 1 phát, không lười được, và
 *   LUÔN NHÌN THẤY rằng có lựa chọn khác.
 *
 * ⚠️ Vẫn GÕ TAY được — 6 nút chỉ là lối tắt, không phải cái lồng.
 */
const CONDITION_PRESETS = [
  "Zin All · HT 98-99%",
  "Zin All · HT 95-97%",
  "Đã thay pin",
  "Báo LKCH",
  "Nguyên seal",
  "Hàng KH PASS",
] as const

/** Mặc định của shop 3 Tốt — hàng qua sử dụng, zin, hình thức đẹp */
const DEFAULT_CONDITION = "Zin All · HT 98-99%"

/* ==========================================================================
 * 🆕 ĐỊNH DANH MÁY — IMEI (điện thoại) HAY SERIAL (iPad Wi-Fi/MacBook/Watch)
 * ==========================================================================
 *
 * VÌ SAO CÓ KHỐI NÀY:
 *   Trước đây ô định danh ép CỨNG 15 chữ số vì mặc định mọi "máy" là điện thoại.
 *   Nhưng iPad Wi-Fi, MacBook, Apple Watch KHÔNG có IMEI — chúng dùng SERIAL
 *   (chữ + số, VD "C7XYZ1AB2CD3"). Ép 15 số → không nhập được những máy đó.
 *
 * CÁCH LÀM:
 *   Mỗi sản phẩm mang sẵn idType (lấy từ DB: "IMEI" hoặc "SERIAL").
 *   Ô nhập TỰ ĐỔI LUẬT theo idType của sản phẩm đang chọn:
 *     - IMEI   → đúng 15 chữ số (giữ nguyên luật cũ, có kiểm checksum ở server).
 *     - SERIAL → chữ + số, 6–20 ký tự, KHÔNG cắt chữ cái, không kiểm checksum.
 *   Serial vẫn lưu vào chính cột "imei" của ProductUnit → tự liên thông sẵn
 *   với Bán hàng & Bảo hành, không phải làm lại.
 */
type IdType = "IMEI" | "SERIAL"

/** Cắt về chữ số (dùng cho IMEI) */
const cleanImei = (v: string) => v.replace(/\D/g, "")
/** Giữ chữ + số, viết hoa (dùng cho SERIAL) */
const cleanSerial = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, "")

/** Làm sạch định danh theo đúng loại của sản phẩm */
function cleanIdent(v: string, idType: IdType) {
  return idType === "SERIAL" ? cleanSerial(v) : cleanImei(v)
}
/** Định danh đã hợp lệ chưa? IMEI = 15 số · SERIAL = 6–20 ký tự chữ+số */
function identOk(v: string, idType: IdType) {
  const s = cleanIdent(v, idType)
  return idType === "SERIAL" ? s.length >= 6 && s.length <= 20 : s.length === 15
}

/* ====== 1 máy trong bảng nhập ====== */
type UnitRow = {
  imei: string // giữ tên "imei" cho gọn — thực chất là ĐỊNH DANH (IMEI hoặc Serial)
  condition: string // CHỮ TỰ DO — điền sẵn mặc định, sửa/xoá thoải mái
  cost: string // giá vốn riêng — trống = lấy giá mặc định
  sell: string // 🆕 GIÁ BÁN riêng máy này — trống = dùng giá chung của model
  note: string
}

const emptyUnit = (): UnitRow => ({
  imei: "",
  condition: DEFAULT_CONDITION, // 🆕 điền sẵn — không còn để trống
  cost: "",
  sell: "", // 🆕
  note: "",
})

export default function PurchaseClient({
  purchases,
  suppliers,
  products,
  currentBranch,
  canSeeDebt,
  branches,
  selectedBranchId,
  selectedSupplierId = "",
}: {
  purchases: any[]
  suppliers: any[]
  products: any[]
  currentBranch: any
  canSeeDebt: boolean
  branches: any[]
  selectedBranchId: string
  selectedSupplierId?: string // 🆕 NCC đang lọc
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  /* ══════════ BỘ LỌC — tính một lần, dùng cho cả máy tính lẫn điện thoại ══════════ */
  const sp = useSearchParams()

  /* 🆕 Ô TÌM NHANH trong danh sách phiếu — trước đây KHÔNG CÓ, muốn tìm một
   * phiếu phải lật từng trang. Tìm được mã phiếu, tên NCC, tên nhân viên lập. */
  const [listQuery, setListQuery] = useState("")
  // 🆕 Tình trạng áp cho cả lô máy — gõ tay được
  const [bulkCondition, setBulkCondition] = useState("")
  const filterCount = [
    selectedSupplierId,
    sp.get("from") || sp.get("to"),
    // Chi nhánh chỉ tính là "đang lọc" khi khác mặc định
    sp.get("branch"),
  ].filter(Boolean).length

  const rangeLabel = (() => {
    const f = sp.get("from")
    const t = sp.get("to")
    const vi = (x: string) => x.split("-").reverse().join("/")
    if (f && t) return `${vi(f)} – ${vi(t)}`
    if (f) return `từ ${vi(f)}`
    if (t) return `đến ${vi(t)}`
    return "tất cả thời gian"
  })()

  const supplierName =
    suppliers.find((s: any) => s.id === selectedSupplierId)?.name ??
    "Nhà cung cấp"

  /** Giữ nguyên các bộ lọc khác khi đổi một cái */
  const hrefWith = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams(sp.toString())
    for (const [k, v] of Object.entries(patch)) {
      if (v) p.set(k, v)
      else p.delete(k)
    }
    const q = p.toString()
    return q ? `/purchases?${q}` : "/purchases"
  }

  /* Tổng hợp theo NCC đang lọc — đúng câu hỏi thực tế của chủ shop */
  const branchChips = (
    <>
      {branches?.map((b: any) => (
        <Link
          key={b.id}
          href={hrefWith({ branch: b.id })}
          className={`inline-flex h-9 items-center whitespace-nowrap rounded-full border px-3 text-xs font-medium transition ${
            selectedBranchId === b.id
              ? "border-primary bg-primary text-primary-foreground"
              : "border-gray-300 hover:bg-secondary"
          }`}
        >
          {b.name}
        </Link>
      ))}
      <Link
        href={hrefWith({ branch: "all" })}
        className={`inline-flex h-9 items-center whitespace-nowrap rounded-full border px-3 text-xs font-medium transition ${
          selectedBranchId === "all"
            ? "border-primary bg-primary text-primary-foreground"
            : "border-gray-300 hover:bg-secondary"
        }`}
      >
        Tất cả
      </Link>
    </>
  )

  /* Ô chọn NCC — dùng SearchableSelect nên gõ rời từ được, VD "hoang anh" */
  const supplierPicker = (
    <SearchableSelect
      options={suppliers.map((x: any) => ({
        value: x.id,
        label: x.name,
        sub: x.phone ?? undefined,
      }))}
      value={selectedSupplierId}
      onChange={(v) => router.push(hrefWith({ sup: v || undefined }))}
      emptyOption={{ value: "", label: "— Tất cả nhà cung cấp —" }}
      placeholder="Gõ tên NCC để tìm..."
    />
  )
  const [tab, setTab] = useState<"list" | "new">("list")
  const [msg, setMsg] = useState<any>(null)

  // Danh sách có thể được bổ sung tại chỗ (tạo mới model / NCC)
  const [productList, setProductList] = useState<any[]>(products)
  const [supplierList, setSupplierList] = useState<any[]>(suppliers)

  // ===== Phiếu nhập =====
  const [supplierId, setSupplierId] = useState("")

  // 🆕 KHO NHẬN HÀNG — mặc định là CN đang đứng, NHƯNG cho phép đổi ngay tại đây.
  //    Trước đây phiếu nhập luôn ghi vào currentBranch → quên đổi CN ở sidebar là
  //    hàng đi lạc kho mà không có cảnh báo nào.
  const [importBranchId, setImportBranchId] = useState<string>(currentBranch.id)
  const importBranch =
    (branches || []).find((b: any) => b.id === importBranchId) || currentBranch
  const [dueDate, setDueDate] = useState("")
  const [paidAmount, setPaidAmount] = useState("0")
  const [payMethod, setPayMethod] = useState("CASH")
  const [note, setNote] = useState("")
  const [items, setItems] = useState<any[]>([])

  // ===== Dòng đang soạn =====
  const [pickProductId, setPickProductId] = useState("")
  /* 🆕 GỢI Ý GIÁ VỐN — lấy từ lần nhập gần nhất của chính sản phẩm này.
   * Phụ kiện nhập đi nhập lại hàng chục lần mà giá gần như không đổi; bắt
   * nhân viên nhớ giá từng mã là không thực tế, nhớ sai thì lãi tính sai. */
  const [priceHint, setPriceHint] = useState<any>(null)
  const [pickCost, setPickCost] = useState("") // giá vốn MẶC ĐỊNH
  const [pickQty, setPickQty] = useState("1") // phụ kiện
  const [unitRows, setUnitRows] = useState<UnitRow[]>([emptyUnit()])
  const [scanIdx, setScanIdx] = useState<number | null>(null)
  const [pasteBox, setPasteBox] = useState("")
  const [showPaste, setShowPaste] = useState(false)

  // ===== Modal tạo mới =====
  const [showNewProduct, setShowNewProduct] = useState(false)
  const [showNewSupplier, setShowNewSupplier] = useState(false)
  const [page, setPage] = useState(1)

  /* 🆕 Lọc theo ô tìm nhanh — tìm rời từ, bỏ dấu tiếng Việt.
   * Gộp mã phiếu + tên NCC + tên nhân viên vào một chuỗi để gõ gì cũng ra. */
  const shownPurchases = useMemo(() => {
    if (!listQuery.trim()) return purchases
    return purchases.filter((p: any) =>
      matchWords(
        `${p.code} ${p.supplierName ?? ""} ${p.staffName ?? ""} ${p.note ?? ""}`,
        listQuery
      )
    )
  }, [purchases, listQuery])

  // Phân trang 15 dòng/trang cho danh sách phiếu nhập (tab Lịch sử)
  useEffect(() => {
    setPage(1)
  }, [shownPurchases.length, tab, listQuery])
  const PAGE_SIZE = 15
  const totalPages = Math.max(1, Math.ceil(shownPurchases.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pagedPurchases = shownPurchases.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  )

  /* Tổng hợp theo NCC — tính trên danh sách ĐANG HIỆN (đã lọc + đã tìm) */
  const sup = useMemo(() => {
    const src = shownPurchases
    const total = src.reduce((a: number, p: any) => a + p.totalAmount, 0)
    const paid = src.reduce((a: number, p: any) => a + (p.paidAmount ?? 0), 0)
    const units = src.reduce((a: number, p: any) => a + (p.unitCount ?? 0), 0)
    return { count: src.length, total, paid, debt: total - paid, units }
  }, [shownPurchases])


  const pickedProduct = productList.find((p) => p.id === pickProductId)
  const selectedSupplier = supplierList.find((s) => s.id === supplierId)

  // 🆕 Loại định danh của sản phẩm đang chọn (mặc định IMEI cho tương thích ngược)
  const pickedIdType: IdType = pickedProduct?.idType === "SERIAL" ? "SERIAL" : "IMEI"
  const identLabel = pickedIdType === "SERIAL" ? "Serial" : "IMEI"

  /* ---------- Tiền ---------- */
  const totalAmount = useMemo(
    () => items.reduce((s, i) => s + (i.lineTotal ?? i.costPrice * i.qty), 0),
    [items]
  )
  const paid = parseVND(paidAmount)
  const debt = totalAmount - paid
  const isNoSupplier = !supplierId

  /* ---------- Chọn NCC → gợi ý hạn trả ---------- */
  const handleSupplierChange = (id: string) => {
    setSupplierId(id)
    const s = supplierList.find((x) => x.id === id)
    if (s?.paymentTermDays) {
      const d = new Date()
      d.setDate(d.getDate() + s.paymentTermDays)
      setDueDate(d.toISOString().slice(0, 10))
    } else {
      setDueDate("")
    }
    if (!id) setPaidAmount(String(totalAmount))
  }

  /* ---------- Reset dòng soạn khi đổi sản phẩm ---------- */
  const handlePickProduct = (id: string) => {
    setPickProductId(id)
    setPickCost("")
    setPickQty("1")
    setUnitRows([emptyUnit()])
    setPasteBox("")
    setShowPaste(false)
    setMsg(null)
    setPriceHint(null)

    // 🆕 Tra giá lần nhập trước và ĐIỀN SẴN — sửa lại được nếu giá đổi
    if (id) {
      getLastPurchasePrice(id).then((r: any) => {
        if (!r?.found) return
        setPriceHint(r)
        setPickCost(String(r.lastPrice))
      })
    }
  }

  /* ---------- Dán nhiều định danh (IMEI hoặc Serial) ---------- */
  const applyPaste = () => {
    // 🆕 Làm sạch + lọc theo ĐÚNG luật của sản phẩm đang chọn
    const list = pasteBox
      .split(/[\s,;\n\t]+/)
      .map((i) => cleanIdent(i, pickedIdType))
      .filter((i) => identOk(i, pickedIdType))

    if (list.length === 0) {
      setMsg({
        type: "err",
        text:
          pickedIdType === "SERIAL"
            ? "Không tìm thấy Serial hợp lệ (chữ + số, 6–20 ký tự) trong ô dán"
            : "Không tìm thấy IMEI hợp lệ (15 chữ số) trong ô dán",
      })
      return
    }
    const seen = new Set<string>()
    const rows: UnitRow[] = []
    for (const ident of list) {
      if (seen.has(ident)) continue
      seen.add(ident)
      // emptyUnit() đã mang sẵn DEFAULT_CONDITION → dán 20 máy vẫn có tình trạng
      rows.push({ ...emptyUnit(), imei: ident })
    }
    setUnitRows(rows)
    setPasteBox("")
    setShowPaste(false)
    setMsg({
      type: "ok",
      text: `Đã tạo ${rows.length} dòng máy — mặc định "${DEFAULT_CONDITION}". Máy nào khác thì bấm nút sửa lại.`,
    })
  }

  /* ---------- Chỉnh 1 ô trong bảng máy ---------- */
  const setUnit = (idx: number, key: keyof UnitRow, val: string) => {
    setUnitRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [key]: val } : r)))
  }

  /* ---------- 🆕 Đặt tình trạng cho TẤT CẢ máy trong bảng ---------- */
  const setConditionForAll = (c: string) => {
    setUnitRows((prev) => prev.map((r) => ({ ...r, condition: c })))
    setMsg({ type: "ok", text: `Đã đặt "${c}" cho tất cả ${unitRows.length} máy` })
  }

  /* ---------- Áp dụng dòng 1 cho tất cả ---------- */
  const applyFirstToAll = () => {
    if (unitRows.length < 2) return
    const f = unitRows[0]
    setUnitRows((prev) =>
      prev.map((r, i) =>
        i === 0 ? r : { ...r, condition: f.condition, cost: f.cost, note: f.note }
      )
    )
    setMsg({ type: "ok", text: "Đã áp dụng tình trạng · giá vốn · ghi chú của dòng 1 cho tất cả máy" })
  }

  /* ---------- Thêm dòng hàng vào phiếu ---------- */
  const addItem = () => {
    setMsg(null)
    if (!pickedProduct) {
      setMsg({ type: "err", text: "Chưa chọn sản phẩm" })
      return
    }
    const defCost = parseVND(pickCost)

    /* ===== Hàng có định danh (IMEI hoặc Serial) ===== */
    if (pickedProduct.hasImei) {
      const seen = new Set<string>()
      const units: any[] = []

      for (const r of unitRows) {
        // 🆕 Làm sạch theo đúng loại: IMEI cắt về số · Serial giữ chữ+số
        const ident = cleanIdent(r.imei, pickedIdType)
        if (!identOk(ident, pickedIdType)) continue
        if (seen.has(ident)) {
          setMsg({ type: "err", text: `${identLabel} ${ident} bị lặp lại` })
          return
        }
        seen.add(ident)

        const c = parseVND(r.cost)
        const finalCost = c > 0 ? c : defCost
        if (finalCost <= 0) {
          setMsg({
            type: "err",
            text: `Máy ${ident} chưa có giá vốn — điền "Giá vốn mặc định" hoặc giá riêng cho máy này`,
          })
          return
        }

        // Tình trạng KHÔNG được để trống nữa → rơi về mặc định, không để null lọt DB.
        const cond = r.condition.trim() || DEFAULT_CONDITION

        units.push({
          imei: ident, // lưu vào cột imei của ProductUnit (dùng chung cho cả serial)
          condition: cond,
          costPrice: finalCost,
          salePrice: parseVND(r.sell) > 0 ? parseVND(r.sell) : null, // 🆕
          note: r.note.trim() || null,
        })
      }

      if (units.length === 0) {
        setMsg({
          type: "err",
          text:
            pickedIdType === "SERIAL"
              ? "Chưa có Serial hợp lệ nào (chữ + số, 6–20 ký tự)"
              : "Chưa có IMEI hợp lệ nào (phải đủ 15 chữ số)",
        })
        return
      }

      const lineTotal = units.reduce((s, u) => s + u.costPrice, 0)

      setItems((prev) => [
        ...prev,
        {
          productId: pickedProduct.id,
          productName: pickedProduct.name,
          sku: pickedProduct.sku,
          hasImei: true,
          idType: pickedIdType, // 🆕 gửi lên server để kiểm đúng luật
          costPrice: Math.round(lineTotal / units.length),
          qty: units.length,
          units,
          lineTotal,
        },
      ])
    } else {
      /* ===== Phụ kiện ===== */
      const qty = Number(pickQty) || 0
      if (defCost <= 0) {
        setMsg({ type: "err", text: "Giá vốn phải lớn hơn 0" })
        return
      }
      if (qty <= 0) {
        setMsg({ type: "err", text: "Số lượng phải lớn hơn 0" })
        return
      }
      setItems((prev) => [
        ...prev,
        {
          productId: pickedProduct.id,
          productName: pickedProduct.name,
          sku: pickedProduct.sku,
          hasImei: false,
          idType: "IMEI", // phụ kiện không dùng, để mặc định
          costPrice: defCost,
          qty,
          units: [],
          lineTotal: defCost * qty,
        },
      ])
    }

    handlePickProduct("")
  }

  /* ---------- Lưu phiếu ---------- */
  const handleSubmit = () => {
    setMsg(null)
    if (items.length === 0) {
      setMsg({ type: "err", text: "Chưa có món nào để nhập" })
      return
    }
    if (paid > totalAmount) {
      setMsg({ type: "err", text: "Trả trước không được lớn hơn tổng tiền" })
      return
    }
    if (isNoSupplier && paid !== totalAmount) {
      setMsg({
        type: "err",
        text: "Hàng lẻ (không có NCC) phải thanh toán đủ — không thể ghi nợ",
      })
      return
    }

    startTransition(async () => {
      const res: any = await createPurchase({
        supplierId: supplierId || null,
        branchId: importBranchId,
        dueDate: dueDate || null,
        paidAmount: paid,
        paymentMethod: payMethod as any,
        note: note.trim() || undefined,
        items: items.map((i) => ({
          productId: i.productId,
          productName: i.productName,
          hasImei: i.hasImei,
          idType: i.idType, // 🆕 kèm loại định danh
          costPrice: i.costPrice,
          qty: i.qty,
          units: i.units,
        })),
      })

      if (res.error) {
        setMsg({ type: "err", text: res.error })
        return
      }

      setMsg({
        type: "ok",
        text: `Đã nhập phiếu ${res.purchaseCode} · ${res.unitCount} máy · Tổng ${formatVND(
          res.totalAmount
        )} · Đã trả ${formatVND(res.paidAmount)}${
          res.debt > 0 ? ` · CÒN NỢ ${formatVND(res.debt)}` : " · Đã trả đủ"
        }`,
      })

      setItems([])
      setSupplierId("")
      setDueDate("")
      setPaidAmount("0")
      setNote("")
      handlePickProduct("")
      setTab("list")
      router.refresh()
    })
  }

  // 🆕 Đếm định danh hợp lệ theo đúng loại của sản phẩm đang chọn
  const validIdentCount = unitRows.filter((r) => identOk(r.imei, pickedIdType)).length

  /* ===================== RENDER ===================== */
  return (
    <div className="p-4 md:p-6 space-y-5">
      {scanIdx !== null && (
        <BarcodeScanner
          onDetected={(code) => {
            setUnit(scanIdx, "imei", code.trim())
            setScanIdx(null)
          }}
          onClose={() => setScanIdx(null)}
        />
      )}
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <PackagePlus className="h-6 w-6 text-blue-600" />
          <div>
            <h1 className="text-2xl font-bold">Nhập hàng</h1>
            <p className="text-sm text-gray-500">
              Hàng vào kho:{" "}
              <span className="rounded bg-blue-100 px-1.5 py-0.5 font-bold text-blue-900">
                {importBranch.name}
              </span>{" "}
              · mỗi máy một tình trạng riêng
            </p>
          </div>
        </div>

        <div className="flex gap-2">
          <Button variant={tab === "new" ? "default" : "outline"} onClick={() => setTab("new")}>
            Tạo phiếu nhập
          </Button>
          <Link
            href="/purchases/tra-hang"
            className="inline-flex h-10 items-center gap-1.5 rounded-md border border-orange-300 bg-orange-50 px-3 text-sm font-semibold text-orange-800 hover:bg-orange-100"
          >
            <Undo2 className="h-4 w-4" />
            Trả hàng NCC
          </Link>
          <Button variant={tab === "list" ? "default" : "outline"} onClick={() => setTab("list")}>
            Lịch sử ({purchases.length})
          </Button>
        </div>
      </div>

      {msg && (
        <div
          className={`flex items-start gap-2 rounded-md border px-4 py-3 text-sm ${
            msg.type === "ok"
              ? "border-green-200 bg-green-50 text-green-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {msg.type === "ok" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{msg.text}</span>
          <button onClick={() => setMsg(null)} className="ml-auto opacity-60 hover:opacity-100">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* ================= TẠO PHIẾU NHẬP ================= */}
      {tab === "new" && (
        <div className="grid gap-5 lg:grid-cols-3">
          {/* ---------------- CỘT TRÁI ---------------- */}
          <div className="space-y-4 lg:col-span-2">
            <div className="rounded-lg border p-4 space-y-3">
              <div className="text-sm font-semibold text-gray-700">
                Bước 1 · Chọn sản phẩm
              </div>

              <div>
                <label className="text-xs text-gray-600">Sản phẩm / Model</label>
                <div className="mt-1 flex gap-2">
                  <SearchableSelect
                    value={pickProductId}
                    onChange={handlePickProduct}
                    placeholder="Gõ tên hoặc SKU để tìm sản phẩm..."
                    options={productList.map((p) => ({
                      value: p.id,
                      label: `${p.name} (${p.sku})`,
                      sub: p.hasImei
                        ? p.idType === "SERIAL"
                          ? "máy (Serial)"
                          : "máy (IMEI)"
                        : "phụ kiện",
                    }))}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowNewProduct(true)}
                    className="shrink-0"
                  >
                    <Plus className="mr-1 h-4 w-4" /> Tạo mới
                  </Button>
                </div>
              </div>

              {pickedProduct && (
                <>
                  <div className="grid gap-3 md:grid-cols-2">
                    <div>
                      <label className="text-xs text-gray-600">
                        Giá vốn mặc định / máy
                        {pickedProduct.hasImei && (
                          <span className="text-gray-400"> (máy nào có giá riêng thì ghi đè)</span>
                        )}
                      </label>
                      <Input
                        value={formatNumber(parseVND(pickCost))}
                        onChange={(e) => setPickCost(e.target.value)}
                        placeholder="0"
                        className="mt-1"
                      />

                      {/* 🆕 GỢI Ý GIÁ TỪ LẦN NHẬP TRƯỚC */}
                      {priceHint?.found && (
                        <div className="mt-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-2">
                          <p className="text-[11px] font-semibold text-emerald-900">
                            💡 Lần nhập gần nhất:{" "}
                            <b>{formatNumber(priceHint.lastPrice)}đ</b>
                            {priceHint.lastAt && (
                              <>
                                {" "}·{" "}
                                {new Date(priceHint.lastAt).toLocaleDateString(
                                  "vi-VN",
                                  { timeZone: "Asia/Ho_Chi_Minh" }
                                )}
                              </>
                            )}
                            {priceHint.lastSupplier && ` · ${priceHint.lastSupplier}`}
                          </p>

                          {priceHint.history?.length > 1 && (
                            <p className="mt-0.5 text-[10px] text-emerald-800">
                              {priceHint.totalTimes} lần nhập ·{" "}
                              {priceHint.history
                                .map(
                                  (h: any) =>
                                    `${formatNumber(h.costPrice)}đ${
                                      h.at
                                        ? " (" +
                                          new Date(h.at).toLocaleDateString(
                                            "vi-VN",
                                            {
                                              timeZone: "Asia/Ho_Chi_Minh",
                                              day: "2-digit",
                                              month: "2-digit",
                                            }
                                          ) +
                                          ")"
                                        : ""
                                    }`
                                )
                                .join(" · ")}
                            </p>
                          )}

                          {/* Cảnh báo khi giá đang gõ lệch nhiều so với lần trước */}
                          {parseVND(pickCost) > 0 &&
                            priceHint.lastPrice > 0 &&
                            Math.abs(parseVND(pickCost) - priceHint.lastPrice) /
                              priceHint.lastPrice >
                              0.3 && (
                              <p className="mt-1 rounded bg-amber-100 px-2 py-1 text-[11px] font-semibold text-amber-900">
                                ⚠ Giá đang nhập lệch hơn 30% so với lần trước —
                                kiểm tra lại kẻo gõ thiếu/thừa số.
                              </p>
                            )}

                          {parseVND(pickCost) !== priceHint.lastPrice && (
                            <button
                              type="button"
                              onClick={() => setPickCost(String(priceHint.lastPrice))}
                              className="mt-1 text-[11px] font-medium text-primary underline"
                            >
                              Dùng lại giá {formatNumber(priceHint.lastPrice)}đ
                            </button>
                          )}
                        </div>
                      )}

                      {priceHint?.found === false && (
                        <p className="mt-1.5 text-[11px] text-muted-foreground">
                          Sản phẩm chưa từng nhập — chưa có giá tham khảo.
                        </p>
                      )}
                    </div>

                    {!pickedProduct.hasImei && (
                      <div>
                        <label className="text-xs text-gray-600">Số lượng</label>
                        <Input
                          type="number"
                          min={1}
                          value={pickQty}
                          onChange={(e) => setPickQty(e.target.value)}
                          className="mt-1"
                        />
                      </div>
                    )}
                  </div>

                  {/* ===== BẢNG MÁY — mỗi định danh 1 dòng ===== */}
                  {pickedProduct.hasImei && (
                    <div className="space-y-2">
                      {/* 🆕 Nhắc rõ máy này dùng IMEI hay Serial */}
                      <div
                        className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${
                          pickedIdType === "SERIAL"
                            ? "bg-violet-50 text-violet-700"
                            : "bg-blue-50 text-blue-700"
                        }`}
                      >
                        <Smartphone className="h-3.5 w-3.5" />
                        {pickedIdType === "SERIAL"
                          ? "Máy dùng SERIAL (iPad Wi-Fi / MacBook / Watch) — chữ + số"
                          : "Máy dùng IMEI (điện thoại) — 15 chữ số"}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-sm font-semibold text-gray-700">
                          <Smartphone className="h-4 w-4 text-blue-600" />
                          Danh sách máy ({validIdentCount} {identLabel} hợp lệ)
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => setShowPaste((v) => !v)}
                            className="inline-flex items-center gap-1 rounded border px-2 py-1 text-xs hover:bg-gray-50"
                          >
                            <ClipboardPaste className="h-3.5 w-3.5" /> Dán nhiều {identLabel}
                          </button>
                          <button
                            type="button"
                            onClick={applyFirstToAll}
                            disabled={unitRows.length < 2}
                            className="inline-flex items-center gap-1 rounded border px-2 py-1 text-xs hover:bg-gray-50 disabled:opacity-40"
                          >
                            <Copy className="h-3.5 w-3.5" /> Áp dụng dòng 1 cho tất cả
                          </button>
                          <button
                            type="button"
                            onClick={() => setUnitRows((p) => [...p, emptyUnit()])}
                            className="inline-flex items-center gap-1 rounded border px-2 py-1 text-xs hover:bg-gray-50"
                          >
                            <Plus className="h-3.5 w-3.5" /> Thêm 1 máy
                          </button>
                        </div>
                      </div>

                      {showPaste && (
                        <div className="rounded-md border bg-gray-50 p-3">
                          <textarea
                            value={pasteBox}
                            onChange={(e) => setPasteBox(e.target.value)}
                            rows={4}
                            placeholder={
                              pickedIdType === "SERIAL"
                                ? "Dán Serial từ Excel — mỗi serial 1 dòng\nC7XYZ1AB2CD3\nDMPW4Q9XH7K2"
                                : "Dán IMEI từ Excel — mỗi IMEI 1 dòng\n354569110123456\n354569110123457"
                            }
                            className="w-full rounded-md border border-gray-300 p-2 font-mono text-xs"
                          />
                          <div className="mt-2 flex gap-2">
                            <Button size="sm" onClick={applyPaste}>
                              Tạo bảng từ {identLabel} đã dán
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => setShowPaste(false)}>
                              Huỷ
                            </Button>
                          </div>
                        </div>
                      )}

                      {/* ===== ĐẶT TÌNH TRẠNG CHO TẤT CẢ MÁY ===== */}
                      {unitRows.length > 1 && (
                        <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-blue-100 bg-blue-50/50 px-3 py-2">
                          <span className="w-full text-xs font-semibold text-gray-700">
                            Đặt cho TẤT CẢ {unitRows.length} máy:
                          </span>

                          {/* 🆕 21/07 — GÕ TAY ĐƯỢC.
                              Nhập 5 máy cùng một tình trạng lạ ("Zin All, cấn
                              nhẹ góc, pin 89%") mà chỉ có nút bấm sẵn thì phải
                              gõ lại 5 lần. Ô này áp một phát cho cả lô. */}
                          <div className="flex w-full gap-2">
                            <Input
                              value={bulkCondition}
                              onChange={(e) => setBulkCondition(e.target.value)}
                              placeholder="Gõ tình trạng rồi bấm Áp dụng — hoặc chọn nhanh bên dưới"
                              className="h-10 flex-1"
                            />
                            <Button
                              type="button"
                              variant="outline"
                              disabled={!bulkCondition.trim()}
                              onClick={() =>
                                setUnitRows((prev) =>
                                  prev.map((r) => ({
                                    ...r,
                                    condition: bulkCondition.trim(),
                                  }))
                                )
                              }
                            >
                              Áp dụng
                            </Button>
                          </div>
                          {CONDITION_PRESETS.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setConditionForAll(c)}
                              className="rounded-full border border-blue-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-blue-800 hover:bg-blue-100"
                            >
                              {c}
                            </button>
                          ))}
                        </div>
                      )}

                      {/* 📱 ĐIỆN THOẠI — mỗi máy một thẻ, ô nhập rộng cả hàng.
                          Bảng 6 cột nhét vào 375px thì ô giá còn ~50px, gõ số
                          tiền không đọc nổi — đây là chỗ dễ nhập sai nhất. */}
                      <div className="space-y-3 md:hidden">
                        {unitRows.map((r, idx) => {
                          const ok = identOk(r.imei, pickedIdType)
                          return (
                            <div
                              key={idx}
                              className={`rounded-lg border-2 p-3 ${
                                ok ? "border-emerald-300 bg-emerald-50/30" : "border-gray-200"
                              }`}
                            >
                              <div className="mb-2 flex items-center justify-between">
                                <span className="text-xs font-bold text-gray-500">
                                  Máy #{idx + 1}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setUnitRows((prev) =>
                                      prev.length === 1
                                        ? [emptyUnit()]
                                        : prev.filter((_, i) => i !== idx)
                                    )
                                  }
                                  className="grid h-9 w-9 place-items-center rounded-full text-red-500 active:bg-red-50"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>

                              <label className="text-[11px] font-semibold uppercase text-gray-600">
                                {identLabel} *
                              </label>
                              <div className="mt-1 flex gap-2">
                                <Input
                                  value={r.imei}
                                  onChange={(e) => setUnit(idx, "imei", e.target.value)}
                                  placeholder={pickedIdType === "SERIAL" ? "VD: C7XYZ1AB2CD3" : "15 chữ số"}
                                  inputMode={pickedIdType === "SERIAL" ? "text" : "numeric"}
                                  className="h-11 flex-1 font-mono"
                                />
                                <button
                                  type="button"
                                  onClick={() => setScanIdx(idx)}
                                  className="grid h-11 w-11 shrink-0 place-items-center rounded-md border active:bg-secondary"
                                >
                                  <Camera className="h-5 w-5" />
                                </button>
                              </div>

                              <label className="mt-2 block text-[11px] font-semibold uppercase text-gray-600">
                                Tình trạng máy
                              </label>
                              <Input
                                value={r.condition}
                                onChange={(e) => setUnit(idx, "condition", e.target.value)}
                                className="mt-1 h-11"
                              />
                              <div className="mt-1.5 flex flex-wrap gap-1.5">
                                {CONDITION_PRESETS.map((c) => (
                                  <button
                                    key={c}
                                    type="button"
                                    onClick={() => setUnit(idx, "condition", c)}
                                    className={`rounded-full border px-2.5 py-1.5 text-[11px] font-medium ${
                                      r.condition === c
                                        ? "border-blue-500 bg-blue-500 text-white"
                                        : "border-gray-300"
                                    }`}
                                  >
                                    {c}
                                  </button>
                                ))}
                              </div>

                              <div className="mt-2 grid grid-cols-2 gap-2">
                                <div>
                                  <label className="text-[11px] font-semibold uppercase text-gray-600">
                                    Giá vốn riêng
                                  </label>
                                  <Input
                                    value={r.cost ? formatNumber(parseVND(r.cost)) : ""}
                                    onChange={(e) => setUnit(idx, "cost", e.target.value)}
                                    placeholder={
                                    priceHint?.found
                                      ? formatNumber(priceHint.lastPrice)
                                      : "theo mặc định"
                                  }
                                    inputMode="numeric"
                                    className="mt-1 h-11 text-right"
                                  />
                                </div>
                                <div>
                                  <label className="text-[11px] font-semibold uppercase text-emerald-700">
                                    Giá bán riêng
                                  </label>
                                  <Input
                                    value={r.sell ? formatNumber(parseVND(r.sell)) : ""}
                                    onChange={(e) => setUnit(idx, "sell", e.target.value)}
                                    placeholder="điền sau cũng được"
                                    inputMode="numeric"
                                    className="mt-1 h-11 border-emerald-300 bg-emerald-50/40 text-right font-semibold"
                                  />
                                </div>
                              </div>

                              <label className="mt-2 block text-[11px] font-semibold uppercase text-gray-600">
                                Ghi chú
                              </label>
                              <Input
                                value={r.note}
                                onChange={(e) => setUnit(idx, "note", e.target.value)}
                                placeholder="—"
                                className="mt-1 h-11"
                              />
                            </div>
                          )
                        })}
                      </div>

                      {/* 💻 MÁY TÍNH — bảng */}
                      <div className="hidden overflow-x-auto rounded-md border md:block">
                        <table className="w-full text-sm">
                          <thead className="bg-gray-50 text-left text-xs text-gray-600">
                            <tr>
                              <th className="w-8 px-2 py-2">#</th>
                              <th className="px-2 py-2">{identLabel} *</th>
                              <th className="px-2 py-2">
                                Tình trạng máy{" "}
                                <span className="font-normal text-gray-400">
                                  (bấm chọn hoặc gõ tay)
                                </span>
                              </th>
                              <th className="px-2 py-2">Giá vốn riêng</th>
                              <th className="px-2 py-2 text-emerald-700">Giá bán riêng</th>
                              <th className="px-2 py-2">Ghi chú</th>
                              <th className="w-8 px-2 py-2"></th>
                            </tr>
                          </thead>
                          <tbody>
                            {unitRows.map((r, idx) => {
                              const ok = identOk(r.imei, pickedIdType)
                              return (
                                <tr key={idx} className="border-t align-top">
                                  <td className="px-2 py-1.5 text-xs text-gray-400">{idx + 1}</td>
                                  <td className="px-2 py-1.5">
                                    <div className="flex items-center gap-1">
                                    <input
                                      value={r.imei}
                                      onChange={(e) => setUnit(idx, "imei", e.target.value)}
                                      placeholder={
                                        pickedIdType === "SERIAL" ? "VD: C7XYZ1AB2CD3" : "15 chữ số"
                                      }
                                      className={`h-9 w-44 rounded-md border px-2 font-mono text-xs ${
                                        r.imei && !ok ? "border-red-300 bg-red-50" : "border-gray-300"
                                      }`}
                                    />
                                    <button
                                      type="button"
                                      onClick={() => setScanIdx(idx)}
                                      title="Quét mã IMEI/Serial"
                                      className="shrink-0 rounded-md border border-gray-300 p-1.5 hover:bg-gray-50"
                                    >
                                      <Camera className="h-4 w-4 text-gray-500" />
                                    </button>
                                    </div>
                                  </td>

                                  {/* ===== Ô TÌNH TRẠNG + 6 NÚT CHỌN NHANH ===== */}
                                  <td className="px-2 py-1.5">
                                    <input
                                      value={r.condition}
                                      onChange={(e) => setUnit(idx, "condition", e.target.value)}
                                      placeholder="Tình trạng máy"
                                      className="h-9 w-full min-w-[260px] rounded-md border border-gray-300 px-2 text-xs"
                                    />
                                    <div className="mt-1 flex flex-wrap gap-1">
                                      {CONDITION_PRESETS.map((c) => {
                                        const active = r.condition.trim() === c
                                        return (
                                          <button
                                            key={c}
                                            type="button"
                                            onClick={() => setUnit(idx, "condition", c)}
                                            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
                                              active
                                                ? "border-blue-500 bg-blue-600 text-white"
                                                : "border-gray-300 bg-white text-gray-600 hover:bg-gray-100"
                                            }`}
                                          >
                                            {c}
                                          </button>
                                        )
                                      })}
                                    </div>
                                  </td>

                                  <td className="px-2 py-1.5">
                                    <input
                                      value={r.cost ? formatNumber(parseVND(r.cost)) : ""}
                                      onChange={(e) => setUnit(idx, "cost", e.target.value)}
                                      placeholder={
                                    priceHint?.found
                                      ? formatNumber(priceHint.lastPrice)
                                      : "theo mặc định"
                                  }
                                      className="h-9 w-28 rounded-md border border-gray-300 px-2 text-right text-xs"
                                    />
                                  </td>

                                  {/* 🆕 GIÁ BÁN RIÊNG TỪNG MÁY — được để trống */}
                                  <td className="px-2 py-1.5">
                                    <input
                                      value={r.sell ? formatNumber(parseVND(r.sell)) : ""}
                                      onChange={(e) => setUnit(idx, "sell", e.target.value)}
                                      placeholder="điền sau cũng được"
                                      className="h-9 w-32 rounded-md border border-emerald-300 bg-emerald-50/40 px-2 text-right text-xs font-semibold text-emerald-900"
                                    />
                                    {parseVND(r.sell) > 0 &&
                                      (parseVND(r.cost) || parseVND(pickCost)) > 0 && (
                                        <p className="mt-0.5 text-right text-[10px] font-medium text-emerald-700">
                                          lãi{" "}
                                          {formatNumber(
                                            parseVND(r.sell) -
                                              (parseVND(r.cost) || parseVND(pickCost))
                                          )}
                                        </p>
                                      )}
                                  </td>
                                  <td className="px-2 py-1.5">
                                    <input
                                      value={r.note}
                                      onChange={(e) => setUnit(idx, "note", e.target.value)}
                                      placeholder="—"
                                      className="h-9 w-32 rounded-md border border-gray-300 px-2 text-xs"
                                    />
                                  </td>
                                  <td className="px-2 py-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setUnitRows((p) =>
                                          p.length === 1
                                            ? [emptyUnit()]
                                            : p.filter((_, i) => i !== idx)
                                        )
                                      }
                                      className="text-red-500 hover:text-red-700"
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </button>
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>

                      <p className="text-xs text-gray-500">
                        {identLabel} bắt buộc.{" "}
                        {pickedIdType === "SERIAL"
                          ? "Serial nhận chữ + số (6–20 ký tự), tự viết hoa."
                          : "IMEI phải đủ 15 chữ số."}{" "}
                        Tình trạng mặc định{" "}
                        <b className="text-gray-700">"{DEFAULT_CONDITION}"</b> — máy nào khác thì
                        bấm nút sửa lại. Giá vốn riêng · ghi chú — để trống thoải mái.
                      </p>
                    </div>
                  )}

                  <Button onClick={addItem} variant="outline" className="w-full">
                    <Plus className="mr-1 h-4 w-4" /> Thêm vào phiếu
                  </Button>
                </>
              )}
            </div>

            {/* ===== Hàng đã thêm ===== */}
            {items.length > 0 && (
              <div className="rounded-lg border">
                <div className="border-b bg-gray-50 px-4 py-2 text-sm font-semibold">
                  Hàng trong phiếu ({items.length} dòng ·{" "}
                  {items.reduce((s, i) => s + i.qty, 0)} món)
                </div>

                <div className="divide-y">
                  {items.map((it, idx) => (
                    <div key={idx} className="p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-medium">{it.productName}</div>
                          <div className="text-xs text-gray-500">
                            {it.sku} · SL {it.qty} · TB {formatVND(it.costPrice)}/cái
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-semibold">{formatVND(it.lineTotal)}</span>
                          <button
                            onClick={() => setItems((p) => p.filter((_, i) => i !== idx))}
                            className="text-red-500 hover:text-red-700"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      {it.hasImei && (
                        <div className="mt-2 space-y-1">
                          {it.units.map((u: any) => (
                            <div
                              key={u.imei}
                              className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded bg-gray-50 px-2 py-1 text-xs"
                            >
                              <span className="font-mono font-semibold">{u.imei}</span>
                              <span className="text-gray-400">·</span>
                              <span className="font-medium text-gray-800">{u.condition}</span>
                              <span className="ml-auto font-semibold text-gray-700">
                                {formatVND(u.costPrice)}
                              </span>
                              {u.note && (
                                <span className="w-full text-gray-500">Ghi chú: {u.note}</span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* ---------------- CỘT PHẢI ---------------- */}
          <div className="space-y-4">
            <div className="rounded-lg border p-4 space-y-3">
              <div className="text-sm font-semibold text-gray-700">Bước 2 · Nhà cung cấp</div>

              {/* 🆕 CHỌN KHO NHẬN HÀNG — bắt buộc nhìn thấy trước khi lưu phiếu */}
              {branches && branches.length > 1 && (
                <div className="rounded-md border-2 border-blue-300 bg-blue-50 p-2.5">
                  <label className="text-xs font-bold text-blue-900">
                    📦 Hàng này vào kho nào?
                  </label>
                  <select
                    value={importBranchId}
                    onChange={(e) => setImportBranchId(e.target.value)}
                    className="mt-1.5 w-full rounded-md border border-blue-400 bg-white px-3 py-2 text-sm font-semibold"
                  >
                    {branches.map((b: any) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                  {importBranchId !== currentBranch.id && (
                    <p className="mt-1.5 text-xs font-semibold text-orange-700">
                      ⚠ Khác chi nhánh bạn đang đứng ({currentBranch.name}) — hàng sẽ KHÔNG
                      hiện ở POS cho tới khi đổi chi nhánh sang {importBranch.name}
                    </p>
                  )}
                </div>
              )}

              <div>
                <label className="text-xs text-gray-600">Nhà cung cấp</label>
                <div className="mt-1 flex gap-2">
                  <SearchableSelect
                    value={supplierId}
                    onChange={handleSupplierChange}
                    placeholder="Gõ tên nhà cung cấp..."
                    emptyOption={{ value: "", label: "— Hàng lẻ (không có NCC) —" }}
                    options={supplierList.map((s) => ({
                      value: s.id,
                      label: s.name,
                      sub: s.paymentTermDays
                        ? `kỳ hạn ${s.paymentTermDays} ngày`
                        : undefined,
                    }))}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowNewSupplier(true)}
                    className="shrink-0 px-3"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
                {isNoSupplier && (
                  <p className="mt-1 text-xs text-amber-700">
                    Hàng lẻ phải thanh toán đủ — không ghi nợ được
                  </p>
                )}
              </div>

              {!isNoSupplier && (
                <div>
                  <label className="text-xs text-gray-600">
                    Hạn trả nợ
                    {selectedSupplier?.paymentTermDays && (
                      <> (gợi ý {selectedSupplier.paymentTermDays} ngày)</>
                    )}
                  </label>
                  <Input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="mt-1"
                  />
                </div>
              )}

              <div>
                <label className="text-xs text-gray-600">Ghi chú phiếu</label>
                <Input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="VD: Lô hàng tháng 7"
                  className="mt-1"
                />
              </div>
            </div>

            {/* Thanh toán */}
            <div className="rounded-lg border p-4 space-y-3">
              <div className="text-sm font-semibold text-gray-700">Bước 3 · Thanh toán</div>

              <div className="flex justify-between text-sm">
                <span className="text-gray-600">Tổng tiền hàng</span>
                <span className="font-bold">{formatVND(totalAmount)}</span>
              </div>

              <div>
                <label className="text-xs text-gray-600">Trả trước</label>
                <Input
                  value={formatNumber(paid)}
                  onChange={(e) => setPaidAmount(e.target.value)}
                  className="mt-1"
                />
                <div className="mt-1 flex gap-1">
                  <button
                    onClick={() => setPaidAmount("0")}
                    className="rounded border px-2 py-0.5 text-xs hover:bg-gray-50"
                  >
                    Nợ hết
                  </button>
                  <button
                    onClick={() => setPaidAmount(String(totalAmount))}
                    className="rounded border px-2 py-0.5 text-xs hover:bg-gray-50"
                  >
                    Trả đủ
                  </button>
                  <button
                    onClick={() => setPaidAmount(String(Math.round(totalAmount / 2)))}
                    className="rounded border px-2 py-0.5 text-xs hover:bg-gray-50"
                  >
                    Trả 50%
                  </button>
                </div>
              </div>

              {paid > 0 && (
                <div>
                  <label className="text-xs text-gray-600">Hình thức</label>
                  <div className="mt-1 flex gap-1">
                    {[
                      { v: "CASH", l: "Tiền mặt" },
                      { v: "TRANSFER", l: "CK" },
                      { v: "CARD", l: "Thẻ" },
                    ].map((m) => (
                      <button
                        key={m.v}
                        onClick={() => setPayMethod(m.v)}
                        className={`flex-1 rounded-md border px-2 py-1.5 text-xs ${
                          payMethod === m.v
                            ? "border-blue-500 bg-blue-50 font-semibold text-blue-700"
                            : "border-gray-300"
                        }`}
                      >
                        {m.l}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div
                className={`flex justify-between rounded-md p-3 ${
                  debt > 0 ? "bg-red-50" : "bg-green-50"
                }`}
              >
                <span className="font-semibold">{debt > 0 ? "CÒN NỢ NCC" : "Đã trả đủ"}</span>
                <span className={`font-bold ${debt > 0 ? "text-red-600" : "text-green-700"}`}>
                  {formatVND(debt)}
                </span>
              </div>

              <Button
                onClick={handleSubmit}
                disabled={isPending || items.length === 0}
                size="lg"
                className="w-full"
              >
                {isPending ? "Đang lưu…" : "Xác nhận nhập hàng"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ================= LỊCH SỬ ================= */}
      {tab === "list" && (
        <>
        {/* ═══ BỘ LỌC GỌN — gom thời gian · chi nhánh · NCC vào một khối ═══
            Trước đây 9 nút thời gian + 3 nút chi nhánh xổ thẳng ra, chiếm gần
            1/4 trang trước khi thấy dữ liệu. */}

        {/* 📱 ĐIỆN THOẠI — trượt từ đáy */}
        <div className="mb-3 md:hidden">
          <FilterSheet activeCount={filterCount} onClear="/purchases">
            <DateRangeFilter defaultLabel="Tất cả thời gian" />
            {branches && branches.length > 1 && (
              <SheetGroup label="Chi nhánh">
                {branchChips}
              </SheetGroup>
            )}
            <SheetGroup label="Nhà cung cấp">
              <div className="w-full">{supplierPicker}</div>
            </SheetGroup>
          </FilterSheet>
        </div>

        {/* 💻 MÁY TÍNH — khối đóng/mở */}
        <details open={filterCount > 0} className="group mb-4 hidden md:block">
          <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg border bg-card px-3 py-2 transition hover:bg-secondary/50">
            <SlidersHorizontal className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="text-sm font-medium">Bộ lọc</span>
            {filterCount > 0 ? (
              <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-primary-foreground">
                {filterCount} đang bật
              </span>
            ) : (
              <span className="text-xs text-muted-foreground">
                thời gian · chi nhánh · nhà cung cấp
              </span>
            )}
            <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-muted-foreground transition group-open:rotate-180" />
          </summary>

          <div className="mt-2 space-y-3 rounded-lg border bg-card p-3">
            <DateRangeFilter defaultLabel="Tất cả thời gian" />

            {branches && branches.length > 1 && (
              <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center">
                <span className="shrink-0 text-xs font-semibold text-muted-foreground sm:w-24">
                  Chi nhánh
                </span>
                <div className="flex flex-wrap gap-1.5">{branchChips}</div>
              </div>
            )}

            <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center">
              <span className="shrink-0 text-xs font-semibold text-muted-foreground sm:w-24">
                Nhà cung cấp
              </span>
              <div className="max-w-md flex-1">{supplierPicker}</div>
            </div>

            {filterCount > 0 && (
              <Link
                href="/purchases"
                className="inline-flex items-center gap-1 text-xs font-medium text-destructive hover:underline"
              >
                <X className="h-3 w-3" /> Xoá toàn bộ bộ lọc
              </Link>
            )}
          </div>
        </details>

        {/* ═══ 🆕 TỔNG HỢP THEO NHÀ CUNG CẤP ═══
            Đúng câu hỏi thực tế: "đã nhập của A trong tháng này bao nhiêu
            phiếu, hết bao nhiêu tiền, còn nợ mấy đồng, giá trung bình sao". */}
        {selectedSupplierId && (
          <div className="mb-4 rounded-lg border-2 border-primary/40 bg-primary/5 p-3">
            <p className="mb-2 text-sm font-bold">
              📊 {supplierName} · {rangeLabel}
            </p>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
              <SumBox label="Số phiếu" value={String(sup.count)} />
              <SumBox label="Số máy" value={String(sup.units)} />
              <SumBox label="Tổng tiền" value={formatNumber(sup.total)} />
              {canSeeDebt && (
                <SumBox
                  label="Còn nợ"
                  value={formatNumber(sup.debt)}
                  danger={sup.debt > 0}
                />
              )}
              <SumBox
                label="Giá vốn TB/máy"
                value={sup.units > 0 ? formatNumber(Math.round(sup.total / sup.units)) : "—"}
              />
            </div>
          </div>
        )}
        {/* 🆕 Ô TÌM NHANH — mã phiếu · nhà cung cấp · nhân viên lập */}
        <div className="relative mb-3 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <Input
            value={listQuery}
            onChange={(e) => setListQuery(e.target.value)}
            placeholder="Tìm mã phiếu, nhà cung cấp, nhân viên..."
            className="h-11 pl-9"
          />
          {listQuery && (
            <button
              type="button"
              onClick={() => setListQuery("")}
              className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-gray-400 hover:bg-secondary"
              aria-label="Xoá tìm kiếm"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {listQuery && (
          <p className="mb-2 text-xs text-muted-foreground">
            Tìm thấy <b className="text-foreground">{shownPurchases.length}</b>{" "}
            phiếu khớp &ldquo;{listQuery}&rdquo;
          </p>
        )}

        {/* 📱 ĐIỆN THOẠI — thẻ dọc */}
        <MobileList
          empty={
            <div className="rounded-xl border p-8 text-center text-gray-500">
              <PackagePlus className="mx-auto mb-2 h-8 w-8 opacity-40" />
              <p className="text-sm">Chưa có phiếu nhập nào</p>
            </div>
          }
        >
          {pagedPurchases.map((p) => (
            <MobileCard
              key={p.id}
              href={`/purchases/${p.id}`}
              accent={
                p.isOverdue
                  ? "border-l-red-500"
                  : p.isDueSoon
                  ? "border-l-amber-400"
                  : "border-l-emerald-500"
              }
              title={p.supplierName || "Hàng lẻ (không NCC)"}
              subtitle={p.code}
              right={
                <>
                  <span className="text-sm font-bold tabular text-primary">
                    {formatNumber(p.totalAmount)}
                  </span>
                  {canSeeDebt && p.debt > 0 && (
                    <p className="text-[11px] font-semibold text-red-600">
                      nợ {formatNumber(p.debt)}
                    </p>
                  )}
                </>
              }
              badges={
                <>
                  <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] text-muted-foreground">
                    {p.unitCount} máy · {p.itemCount} dòng
                  </span>
                  {canSeeDebt && p.isOverdue && (
                    <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
                      QUÁ HẠN
                    </span>
                  )}
                  {canSeeDebt && !p.isOverdue && p.isDueSoon && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                      SẮP ĐẾN HẠN
                    </span>
                  )}
                  {canSeeDebt && p.debt === 0 && (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      Đã trả đủ
                    </span>
                  )}
                </>
              }
              meta={
                <>
                  {new Date(p.createdAt).toLocaleDateString("vi-VN", {
                    timeZone: "Asia/Ho_Chi_Minh",
                  })}
                  {canSeeDebt && p.dueDate && (
                    <span className="float-right">
                      Hạn trả:{" "}
                      {new Date(p.dueDate).toLocaleDateString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })}
                    </span>
                  )}
                </>
              }
            />
          ))}
        </MobileList>

        {/* 💻 MÁY TÍNH — bảng đầy đủ */}
        <div className="hidden overflow-x-auto rounded-lg border md:block">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-gray-600">
              <tr>
                <th className="px-3 py-2">Mã phiếu</th>
                <th className="px-3 py-2">Ngày</th>
                <th className="px-3 py-2">Nhà cung cấp</th>
                <th className="px-3 py-2 text-center">Máy</th>
                <th className="px-3 py-2 text-right">Tổng tiền</th>
                {canSeeDebt && (
                  <>
                    <th className="px-3 py-2 text-right">Đã trả</th>
                    <th className="px-3 py-2 text-right">Còn nợ</th>
                    <th className="px-3 py-2">Hạn trả</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {purchases.length === 0 && (
                <tr>
                  <td
                    colSpan={canSeeDebt ? 8 : 5}
                    className="px-3 py-10 text-center text-gray-500"
                  >
                    <PackagePlus className="mx-auto mb-2 h-8 w-8 opacity-40" />
                    Chưa có phiếu nhập nào
                  </td>
                </tr>
              )}

              {pagedPurchases.map((p) => (
                <tr
                  key={p.id}
                  className={`border-t hover:bg-gray-50 ${p.isOverdue ? "bg-red-50/40" : ""}`}
                >
                  <td className="px-3 py-2 font-mono text-xs font-semibold">
                    <Link href={`/purchases/${p.id}`} className="text-primary hover:underline">
                      {p.code}
                    </Link>
                  </td>
                  <td className="px-3 py-2 text-xs text-gray-500">{formatDate(p.createdAt)}</td>
                  <td className="px-3 py-2">
                    <span className="flex items-center gap-1">
                      {p.supplierId && <Truck className="h-3 w-3 text-gray-400" />}
                      {p.supplierName}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-center">{p.unitCount ?? p.itemCount}</td>
                  <td className="px-3 py-2 text-right font-semibold">
                    {formatVND(p.totalAmount)}
                  </td>

                  {canSeeDebt && (
                    <>
                      <td className="px-3 py-2 text-right text-green-700">
                        {formatVND(p.paidAmount)}
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-bold ${
                          p.debt > 0 ? "text-red-600" : "text-gray-400"
                        }`}
                      >
                        {p.debt > 0 ? formatVND(p.debt) : "Đã trả đủ"}
                      </td>
                      <td className="px-3 py-2 text-xs">
                        {p.dueDate ? (
                          <span
                            className={
                              p.isOverdue
                                ? "font-bold text-red-600"
                                : p.isDueSoon
                                ? "font-semibold text-amber-700"
                                : "text-gray-500"
                            }
                          >
                            {formatDate(p.dueDate)}
                            {p.isOverdue && (
                              <span className="ml-1 inline-flex items-center gap-0.5">
                                <AlertTriangle className="h-3 w-3" /> quá {Math.abs(p.daysLeft)}{" "}
                                ngày
                              </span>
                            )}
                            {p.isDueSoon && (
                              <span className="ml-1 inline-flex items-center gap-0.5">
                                <Clock className="h-3 w-3" /> còn {p.daysLeft} ngày
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* ===== PHÂN TRANG 15 DÒNG/TRANG ===== */}
        {totalPages > 1 && (
          <div className="mt-4 flex items-center justify-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={safePage <= 1}
              onClick={() => setPage(Math.max(1, safePage - 1))}
            >
              <ChevronLeft className="h-4 w-4" /> Trước
            </Button>

            {Array.from(new Set([1, safePage - 1, safePage, safePage + 1, totalPages]))
              .filter((n) => n >= 1 && n <= totalPages)
              .sort((a, b) => a - b)
              .map((n, idx, arr) => (
                <span key={n} className="flex items-center gap-2">
                  {idx > 0 && arr[idx - 1] < n - 1 && (
                    <span className="text-xs text-muted-foreground">…</span>
                  )}
                  <button
                    onClick={() => setPage(n)}
                    className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                      n === safePage
                        ? "border-primary bg-primary text-primary-foreground"
                        : "hover:bg-secondary"
                    }`}
                  >
                    {n}
                  </button>
                </span>
              ))}

            <Button
              size="sm"
              variant="outline"
              disabled={safePage >= totalPages}
              onClick={() => setPage(Math.min(totalPages, safePage + 1))}
            >
              Sau <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        )}
        </>
      )}

      {/* ================= MODAL: TẠO SẢN PHẨM MỚI ================= */}
      {showNewProduct && (
        <NewProductModal
          onClose={() => setShowNewProduct(false)}
          onCreated={(p) => {
            setProductList((prev) => [...prev, p].sort((a, b) => a.name.localeCompare(b.name)))
            handlePickProduct(p.id)
            setShowNewProduct(false)
            setMsg({ type: "ok", text: `Đã tạo sản phẩm ${p.name} (${p.sku})` })
          }}
        />
      )}

      {/* ================= MODAL: TẠO NCC MỚI ================= */}
      {showNewSupplier && (
        <NewSupplierModal
          onClose={() => setShowNewSupplier(false)}
          onCreated={(s) => {
            setSupplierList((prev) => [...prev, s].sort((a, b) => a.name.localeCompare(b.name)))
            handleSupplierChange(s.id)
            setShowNewSupplier(false)
            setMsg({ type: "ok", text: `Đã tạo nhà cung cấp ${s.name}` })
          }}
        />
      )}
    </div>
  )
}
