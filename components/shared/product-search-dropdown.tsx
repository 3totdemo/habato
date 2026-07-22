"use client"

import { useState, useEffect, useRef } from "react"
import { useSession } from "next-auth/react"
import { searchProductsInStock, findStockElsewhere } from "@/actions/product"
import { formatVND, formatIMEI } from "@/lib/utils"
import { Package, MapPin, X, ChevronRight, Plus } from "lucide-react"

/**
 * Dropdown gợi ý sản phẩm khi gõ tên/SKU trong POS
 * - Hàng IMEI: Level 1 (model) → Level 2 (IMEI cụ thể)
 * - Phụ kiện (không IMEI): thêm thẳng vào giỏ với nút "+"
 * - Debounce 250ms
 * - Đóng khi bấm ra ngoài hoặc ESC
 *
 * 🔄 CẬP NHẬT 14/07/2026 — GỠ BỎ HOÀN TOÀN A/B/C
 *    Mỗi máy chỉ còn `condition` — chữ tự do do người nhập chọn từ 6 nút
 *    ("Zin All · HT 98-99%", "Đã thay pin", "Báo LKCH"...).
 *    Không còn lớp dự phòng "Loại A/B/C".
 *
 *    ⚠️ FILE NÀY LÀ MỘT CẶP VỚI pos-client.tsx.
 *       onSelectUnit ở đây phải khớp CHÍNH XÁC với addUnitToCart bên đó.
 *       Sửa lẻ một bên = TypeScript đỏ ngay.
 */

type Unit = {
  id: string
  imei: string
  costPrice: number
  /** 🆕 Giá bán RIÊNG máy này (null = dùng giá chung của model) */
  salePrice?: number | null
  /** 🆕 Giá bán THỰC TẾ đã tính sẵn ở máy chủ: riêng > chung */
  effectivePrice?: number
  condition?: string | null // tình trạng chữ tự do — nguồn sự thật DUY NHẤT
  branchId: string
  branch: { name: string }
}

type ProductResult = {
  id: string
  sku: string
  name: string
  salePrice: number
  marketPrice: number | null
  hasImei: boolean
  stockCount: number
  units: Unit[]
}

type Props = {
  query: string
  onSelectUnit: (unit: {
    id: string
    productId: string
    imei: string
    productName: string
    salePrice: number
    marketPrice: number | null
    condition?: string | null
  }) => void
  onSelectAccessory: (accessory: {
    productId: string
    productName: string
    salePrice: number
    marketPrice: number | null
    stockQty: number
  }) => void
  onClose: () => void
  branchId?: string
}

/** Máy nhập trước 14/07/2026 chưa có condition → hiện nhắc nhở, không bịa */
function conditionLabel(u: Unit) {
  return u.condition?.trim() || "Chưa ghi tình trạng"
}

export function ProductSearchDropdown({
  query,
  onSelectUnit,
  onSelectAccessory,
  onClose,
  branchId,
}: Props) {
  const [results, setResults] = useState<ProductResult[]>([])
  // VÁ 1 — hàng khớp tên nhưng nằm ở chi nhánh khác
  const [elsewhere, setElsewhere] = useState<
    { name: string; branchName: string; qty: number }[]
  >([])
  const [selectedProduct, setSelectedProduct] = useState<ProductResult | null>(null)
  const [loading, setLoading] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  // Chỉ OWNER được thấy giá vốn + "Ưu tiên bán"
  const { data: session } = useSession()
  const isOwner = session?.user?.role === "OWNER"

  // Debounced search: chờ user gõ xong 250ms mới query DB
  useEffect(() => {
    if (query.length < 2) {
      setResults([])
      setElsewhere([])
      return
    }
    setLoading(true)
    const timer = setTimeout(async () => {
      const result = await searchProductsInStock(query, branchId)
      const rows = result.products as ProductResult[]
      setResults(rows)
      setElsewhere(
        rows.length === 0 && branchId
          ? await findStockElsewhere(query, branchId)
          : []
      )
      setLoading(false)
    }, 250)
    return () => clearTimeout(timer)
  }, [query, branchId])

  // Đóng khi click ra ngoài dropdown
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        onClose()
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [onClose])

  if (query.length < 2) return null

  return (
    <div
      ref={containerRef}
      className="absolute left-0 right-0 top-full mt-2 max-h-[500px] overflow-y-auto rounded-md border bg-background shadow-xl z-50"
    >
      {/* Header */}
      <div className="sticky top-0 flex items-center justify-between border-b bg-background/95 backdrop-blur px-4 py-2">
        <p className="text-xs font-semibold uppercase text-muted-foreground">
          {selectedProduct
            ? `IMEI của ${selectedProduct.name}`
            : `Kết quả tìm "${query}"`}
        </p>
        {selectedProduct ? (
          <button
            type="button"
            onClick={() => setSelectedProduct(null)}
            className="text-xs text-primary hover:underline"
          >
            ← Chọn model khác
          </button>
        ) : (
          <button
            type="button"
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Loading */}
      {loading && (
        <div className="p-6 text-center text-sm text-muted-foreground">
          Đang tìm...
        </div>
      )}

      {/* Empty */}
      {!loading && results.length === 0 && !selectedProduct && (
        <div className="p-5 text-center text-muted-foreground">
          <Package className="mx-auto mb-2 h-6 w-6 opacity-40" />
          <p className="text-sm">Không có hàng này ở chi nhánh bạn đang đứng.</p>

          {elsewhere.length > 0 ? (
            <div className="mt-3 rounded-md border-2 border-amber-300 bg-amber-50 p-3 text-left">
              <p className="text-xs font-bold text-amber-900">
                📍 Nhưng chi nhánh khác đang có:
              </p>
              <ul className="mt-1.5 space-y-1">
                {elsewhere.map((e, i) => (
                  <li key={i} className="text-xs text-amber-900">
                    <span className="font-semibold">{e.name}</span> — {e.qty} cái tại{" "}
                    <span className="font-bold">{e.branchName}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[11px] text-amber-800">
                Muốn bán: đổi chi nhánh ở đáy sidebar, hoặc vào Kho → Chuyển kho.
              </p>
            </div>
          ) : (
            <p className="mt-1 text-xs">
              Thử gõ tên khác hoặc quét trực tiếp IMEI (15 số).
            </p>
          )}
        </div>
      )}

      {/* Level 1: List sản phẩm */}
      {!loading && !selectedProduct && results.length > 0 && (
        <ul>
          {results.map((p) => (
            <li key={p.id}>
              {p.hasImei ? (
                /* ===== HÀNG IMEI (điện thoại) ===== */
                <button
                  type="button"
                  onClick={() => {
                    // Nếu chỉ có 1 IMEI → chọn luôn, không cần Level 2
                    if (p.stockCount === 1) {
                      const u = p.units[0]
                      onSelectUnit({
                        id: u.id,
                        productId: p.id,
                        imei: u.imei,
                        productName: p.name,
                        // 🆕 giá riêng của máy, chưa đặt thì lấy giá chung
                        salePrice: u.effectivePrice ?? u.salePrice ?? p.salePrice,
                        marketPrice: p.marketPrice,
                        condition: u.condition ?? null, // mang tình trạng vào giỏ
                      })
                      onClose()
                    } else {
                      setSelectedProduct(p)
                    }
                  }}
                  className="flex w-full items-center justify-between border-t px-4 py-3 text-left hover:bg-secondary/30"
                >
                  <div className="flex-1">
                    <p className="font-medium text-sm">{p.name}</p>
                    <p className="text-xs text-muted-foreground font-mono mt-0.5">
                      {p.sku}
                    </p>
                    <p className="text-sm font-bold text-primary tabular mt-1">
                      {formatVND(p.salePrice)}
                      {p.marketPrice && p.marketPrice > p.salePrice && (
                        <span className="ml-2 text-xs font-normal text-green-700">
                          (rẻ hơn thị trường{" "}
                          {Math.round(
                            ((p.marketPrice - p.salePrice) / p.marketPrice) * 100
                          )}
                          %)
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="text-right ml-3">
                    <span className="inline-flex items-center rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-700">
                      {p.stockCount} máy
                    </span>
                    <ChevronRight className="ml-auto mt-1 h-4 w-4 text-muted-foreground" />
                  </div>
                </button>
              ) : (
                /* ===== PHỤ KIỆN (không IMEI) ===== */
                <button
                  type="button"
                  onClick={() => {
                    onSelectAccessory({
                      productId: p.id,
                      productName: p.name,
                      salePrice: p.salePrice,
                      marketPrice: p.marketPrice,
                      stockQty: p.stockCount,
                    })
                    onClose()
                  }}
                  className="flex w-full items-center justify-between border-t px-4 py-3 text-left hover:bg-secondary/30"
                >
                  <div className="flex-1">
                    <p className="font-medium text-sm">
                      {p.name}
                      <span className="ml-2 inline-flex items-center rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                        Phụ kiện
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground font-mono mt-0.5">
                      {p.sku}
                    </p>
                    <p className="text-sm font-bold text-primary tabular mt-1">
                      {formatVND(p.salePrice)}
                    </p>
                  </div>
                  <div className="text-right ml-3">
                    <span className="inline-flex items-center rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-700">
                      Còn {p.stockCount}
                    </span>
                    <div className="mt-1 inline-flex items-center gap-1 rounded-md bg-primary px-2 py-1 text-xs font-medium text-primary-foreground">
                      <Plus className="h-3 w-3" /> Thêm
                    </div>
                  </div>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {/* Level 2: List IMEI của sản phẩm đã chọn */}
      {!loading && selectedProduct && (
        <ul>
          {selectedProduct.units.map((u, i) => (
            <li key={u.id}>
              <button
                type="button"
                onClick={() => {
                  onSelectUnit({
                    id: u.id,
                    productId: selectedProduct.id,
                    imei: u.imei,
                    productName: selectedProduct.name,
                    // 🆕 giá riêng của máy, chưa đặt thì lấy giá chung
                    salePrice:
                      u.effectivePrice ?? u.salePrice ?? selectedProduct.salePrice,
                    marketPrice: selectedProduct.marketPrice,
                    condition: u.condition ?? null, // mang tình trạng vào giỏ
                  })
                  onClose()
                }}
                className="flex w-full items-start justify-between gap-3 border-t px-4 py-3 text-left hover:bg-secondary/30"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-sm">{formatIMEI(u.imei)}</p>

                  {/* 🆕 GIÁ BÁN CỦA CHÍNH MÁY NÀY — máy cũ mỗi con một giá */}
                  <p className="mt-0.5 text-sm font-bold tabular text-primary">
                    {formatVND(
                      u.effectivePrice ?? u.salePrice ?? selectedProduct.salePrice
                    )}
                    {u.salePrice != null &&
                      u.salePrice !== selectedProduct.salePrice && (
                        <span className="ml-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                          giá riêng
                        </span>
                      )}
                    {(u.effectivePrice ?? u.salePrice ?? selectedProduct.salePrice) <= 0 && (
                      <span className="ml-1.5 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                        chưa đặt giá
                      </span>
                    )}
                  </p>

                  {/* TÌNH TRẠNG MÁY — nguyên câu người nhập chọn/gõ.
                      Đây là thứ nhân viên đọc cho khách khi chọn máy nào để bán. */}
                  <p className="mt-1 rounded bg-secondary px-2 py-1 text-xs leading-snug text-foreground">
                    {conditionLabel(u)}
                  </p>

                  <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3" /> {u.branch.name}
                    </span>
                    {/* Giá vốn CHỈ hiện với OWNER */}
                    {isOwner && (
                      <span className="tabular">
                        Giá vốn: {formatVND(u.costPrice)}
                      </span>
                    )}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  {i === 0 && (
                    <span className="inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary">
                      {isOwner ? "Ưu tiên bán" : "Nên chọn"}
                    </span>
                  )}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* Footer hint */}
      <div className="sticky bottom-0 border-t bg-secondary/30 px-4 py-2 text-[10px] text-muted-foreground">
        💡 Gõ tên/SKU để tìm · Gõ 15 số để scan IMEI · ESC để đóng
      </div>
    </div>
  )
}