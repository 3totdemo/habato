"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { createProduct, createSupplier } from "@/actions/product"
import {
  DuplicateNameWarning,
  type DuplicateProduct,
} from "@/components/shared/duplicate-name-warning"
import Link from "next/link"
import { formatVND } from "@/lib/utils"
import {
  Smartphone,
  DollarSign,
  Warehouse,
  Truck,
  Plus,
  Package,
  Info,
  CheckCircle2,
  RefreshCw,
} from "lucide-react"

type Props = {
  categories: { id: string; name: string }[]
  suppliers: { id: string; name: string }[]
  branches: { id: string; name: string }[]
}

export function NewProductForm({
  categories,
  suppliers: initSuppliers,
  branches,
}: Props) {
  const router = useRouter()
  const [suppliers, setSuppliers] = useState(initSuppliers)

  // Form state
  const [name, setName] = useState("")
  const [sku, setSku] = useState("")
  const [categoryId, setCategoryId] = useState(categories[0]?.id || "")
  const [supplierId, setSupplierId] = useState("")
  const [salePrice, setSalePrice] = useState("")
  const [marketPrice, setMarketPrice] = useState("")
  const [costPrice, setCostPrice] = useState("")
  const [hasImei, setHasImei] = useState(true)
  const [branchId, setBranchId] = useState(branches[0]?.id || "")

  // Nếu có IMEI: nhập list
  const [imeisRaw, setImeisRaw] = useState("")
  // Nếu không IMEI: nhập qty
  const [qty, setQty] = useState("")

  // Popup thêm nhà cung cấp nhanh
  const [showAddSupplier, setShowAddSupplier] = useState(false)
  const [newSupplierName, setNewSupplierName] = useState("")
  const [newSupplierPhone, setNewSupplierPhone] = useState("")

  const [error, setError] = useState("")
  // 🆕 Danh sách mã hàng đã mang tên này — hiện lên để người dùng tự quyết
  const [dups, setDups] = useState<DuplicateProduct[]>([])
  const [success, setSuccess] = useState("")
  const [pending, startTransition] = useTransition()

  // Parse IMEI list từ textarea
  const imeisList = imeisRaw
    .split(/[\n,;\s]+/)
    .map((i) => i.trim())
    .filter((i) => i.length > 0)

  const validImeisCount = imeisList.filter((i) => /^\d{15}$/.test(i)).length

  // Preview lãi gộp
  const previewProfit =
    salePrice && costPrice ? Number(salePrice) - Number(costPrice) : 0
  const previewMargin =
    salePrice && Number(salePrice) > 0
      ? Math.round((previewProfit / Number(salePrice)) * 100)
      : 0

  // Bảng tiền tố mã hàng theo tên nhóm
  const CATEGORY_PREFIX: Record<string, string> = {
    "Điện thoại": "DT",
    "iPhone": "IP",
    "iPad": "IPA",
    "Macbook": "MB",
    "Apple Watch": "AW",
    "Phụ kiện": "PK",
    "Quà tặng": "QT",
    "Sửa chữa": "SC",
  }

  // Sinh mã hàng tự động: <tiền tố nhóm>-<6 số ngẫu nhiên>
  // VD: PK-004821, DT-190233
  function generateSku(): string {
    const catName =
      categories.find((c) => c.id === categoryId)?.name || "SP"
    const prefix = CATEGORY_PREFIX[catName] || "SP"
    const rand = Math.floor(100000 + Math.random() * 900000) // 6 số
    return `${prefix}-${rand}`
  }

  async function handleAddSupplier(e: React.FormEvent) {
    e.preventDefault()
    if (!newSupplierName.trim()) return
    const result = await createSupplier({
      name: newSupplierName.trim(),
      phone: newSupplierPhone.trim() || undefined,
    })
    if (result.error) {
      alert(result.error)
      return
    }
    // Cập nhật list suppliers và chọn nhà cung cấp mới
    setSuppliers((prev) => [
      ...prev,
      { id: result.supplier!.id, name: result.supplier!.name },
    ])
    setSupplierId(result.supplier!.id)
    setNewSupplierName("")
    setNewSupplierPhone("")
    setShowAddSupplier(false)
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    setSuccess("")

    // Validate
    if (!name.trim()) return setError("Vui lòng nhập tên sản phẩm")
    if (!categoryId) return setError("Chọn nhóm sản phẩm")
    if (!costPrice || Number(costPrice) <= 0)
      return setError("Giá vốn phải lớn hơn 0")
    if (!salePrice || Number(salePrice) <= 0)
      return setError("Giá bán phải lớn hơn 0")
    if (Number(salePrice) < Number(costPrice)) {
      const ok = confirm(
        "⚠️ Giá bán THẤP HƠN giá vốn (bán lỗ). Bạn có chắc muốn tiếp tục?"
      )
      if (!ok) return
    }

    if (hasImei) {
      if (validImeisCount === 0)
        return setError("Nhập ít nhất 1 IMEI hợp lệ (15 số)")
    } else {
      if (!qty || Number(qty) <= 0)
        return setError("Số lượng phải lớn hơn 0")
    }

    submit(false)
  }

  /** Gửi lên máy chủ. force = true khi người dùng đã đọc cảnh báo trùng tên. */
  function submit(force: boolean) {
    startTransition(async () => {
      const result: any = await createProduct({
        name: name.trim(),
        sku: sku.trim() ? sku.trim().toUpperCase() : generateSku(),
        categoryId,
        supplierId: supplierId || undefined,
        salePrice: Number(salePrice),
        marketPrice: marketPrice ? Number(marketPrice) : undefined,
        costPrice: Number(costPrice),
        hasImei,
        branchId,
        imeis: hasImei
          ? imeisList.filter((i) => /^\d{15}$/.test(i))
          : undefined,
        qty: !hasImei ? Number(qty) : undefined,
        force,
      })

      // 🆕 Trùng tên → dừng lại, hiện danh sách mã đã có
      if (result.duplicateWarning) {
        setDups(result.duplicates)
        setError("")
        return
      }
      setDups([])

      if (result.error) {
        setError(result.error)
      } else {
        setSuccess(`✓ Đã tạo sản phẩm "${name}"! Đang chuyển...`)
        setTimeout(() => router.push(`/products`), 1500)
      }
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* ===== NHÓM 1: Thông tin sản phẩm ===== */}
      <div>
        <p className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase text-muted-foreground">
          <Package className="h-4 w-4" /> Thông tin sản phẩm
        </p>
        <div className="grid grid-cols-2 gap-4">
          <div className="col-span-2">
            <label className="text-sm font-medium">
              Tên sản phẩm <span className="text-destructive">*</span>
            </label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="VD: iPhone 16 128GB Titan Đen"
              autoFocus
            />
          </div>

          <div>
            <label className="text-sm font-medium">Mã hàng</label>
            <div className="flex gap-2">
              <Input
                value={sku}
                onChange={(e) => setSku(e.target.value.toUpperCase())}
                placeholder="Để trống sẽ tự sinh"
                className="font-mono"
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => setSku(generateSku())}
                title="Tự sinh mã hàng"
              >
                <RefreshCw className="h-4 w-4" />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Bỏ trống → tự sinh theo nhóm (VD: PK-004821)
            </p>
          </div>

          <div>
            <label className="text-sm font-medium">
              Nhóm <span className="text-destructive">*</span>
            </label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              {categories.length === 0 ? (
                <option value="">Chưa có nhóm nào</option>
              ) : (
                categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))
              )}
            </select>
          </div>

          {/* Nhà cung cấp */}
          <div className="col-span-2">
            <label className="text-sm font-medium flex items-center gap-1">
              <Truck className="h-3 w-3" /> Nhà cung cấp
            </label>
            <div className="flex gap-2">
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="flex-1 h-10 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">— Không chọn —</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowAddSupplier(!showAddSupplier)}
              >
                <Plus className="h-4 w-4 mr-1" /> Thêm mới
              </Button>
            </div>
          </div>

          {/* Popup thêm nhà cung cấp inline */}
          {showAddSupplier && (
            <div className="col-span-2 rounded-md border-2 border-dashed border-primary/30 p-4 bg-primary/5">
              <p className="text-sm font-semibold mb-2">
                Thêm nhà cung cấp nhanh
              </p>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  value={newSupplierName}
                  onChange={(e) => setNewSupplierName(e.target.value)}
                  placeholder="Tên nhà cung cấp *"
                />
                <Input
                  value={newSupplierPhone}
                  onChange={(e) => setNewSupplierPhone(e.target.value)}
                  placeholder="SĐT (không bắt buộc)"
                />
              </div>
              <div className="mt-2 flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleAddSupplier}
                  disabled={!newSupplierName.trim()}
                >
                  Lưu nhà cung cấp
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setShowAddSupplier(false)}
                >
                  Huỷ
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ===== NHÓM 2: Giá ===== */}
      <div>
        <p className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase text-muted-foreground">
          <DollarSign className="h-4 w-4" /> Giá
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="text-sm font-medium">
              Giá vốn <span className="text-destructive">*</span>
            </label>
            <Input
              type="number"
              value={costPrice}
              onChange={(e) => setCostPrice(e.target.value)}
              placeholder="18000000"
              className="tabular"
            />
            <p className="text-xs text-muted-foreground mt-1">
              Giá nhập từ NCC
            </p>
          </div>

          <div>
            <label className="text-sm font-medium">
              Giá bán <span className="text-destructive">*</span>
            </label>
            <Input
              type="number"
              value={salePrice}
              onChange={(e) => setSalePrice(e.target.value)}
              placeholder="22990000"
              className="tabular"
            />
            <p className="text-xs text-muted-foreground mt-1">Giá niêm yết</p>
          </div>

          <div>
            <label className="text-sm font-medium">Giá thị trường</label>
            <Input
              type="number"
              value={marketPrice}
              onChange={(e) => setMarketPrice(e.target.value)}
              placeholder="24990000"
              className="tabular"
            />
            <p className="text-xs text-muted-foreground mt-1">
              Để so sánh (option)
            </p>
          </div>
        </div>

        {/* Preview lãi gộp */}
        {salePrice && costPrice && (
          <div className="mt-3 rounded-md bg-secondary/50 p-3 text-sm">
            <span className="text-muted-foreground">Lãi gộp dự kiến: </span>
            <span
              className={`font-bold ${
                previewProfit < 0 ? "text-destructive" : "text-primary"
              }`}
            >
              {formatVND(previewProfit)}
            </span>
            <span className="ml-2 text-muted-foreground">
              (biên {previewMargin}%)
            </span>
            {previewMargin < 8 && previewProfit >= 0 && (
              <span className="ml-2 text-amber-700">⚠️ Biên lãi thấp</span>
            )}
            {previewProfit < 0 && (
              <span className="ml-2 text-destructive">🔴 Bán lỗ</span>
            )}
          </div>
        )}
      </div>

      {/* ===== NHÓM 3: Kiểu quản lý kho ===== */}
      <div>
        <p className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase text-muted-foreground">
          <Warehouse className="h-4 w-4" /> Cách quản lý kho
        </p>

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setHasImei(true)}
            className={`rounded-md border-2 p-4 text-left transition ${
              hasImei
                ? "border-primary bg-primary/5"
                : "border-input hover:border-primary/50"
            }`}
          >
            <div className="flex items-start gap-2">
              <Smartphone className="h-5 w-5 mt-0.5 text-primary" />
              <div>
                <p className="font-semibold text-sm">Theo IMEI (từng máy)</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Điện thoại, tablet — mỗi máy 1 IMEI riêng
                </p>
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setHasImei(false)}
            className={`rounded-md border-2 p-4 text-left transition ${
              !hasImei
                ? "border-primary bg-primary/5"
                : "border-input hover:border-primary/50"
            }`}
          >
            <div className="flex items-start gap-2">
              <Package className="h-5 w-5 mt-0.5 text-primary" />
              <div>
                <p className="font-semibold text-sm">Theo số lượng</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Phụ kiện: sạc, ốp, cường lực — chỉ đếm số cái
                </p>
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* ===== NHÓM 4: Nhập lô đầu ===== */}
      <div>
        <p className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase text-muted-foreground">
          <Plus className="h-4 w-4" /> Nhập lô đầu tiên vào kho
        </p>

        <div className="mb-3">
          <label className="text-sm font-medium">Chi nhánh nhập vào</label>
          <select
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
            className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
          >
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>

        {hasImei ? (
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-sm font-medium">Danh sách IMEI</label>
              {imeisList.length > 0 && (
                <span className="text-xs flex items-center gap-1 text-green-700">
                  <CheckCircle2 className="h-3 w-3" />
                  {validImeisCount} hợp lệ
                  {imeisList.length > validImeisCount && (
                    <span className="text-destructive ml-2">
                      · {imeisList.length - validImeisCount} sai format
                    </span>
                  )}
                </span>
              )}
            </div>
            <textarea
              value={imeisRaw}
              onChange={(e) => setImeisRaw(e.target.value)}
              rows={6}
              placeholder={"354569110123456\n354569110123457\n..."}
              className="w-full font-mono text-sm rounded-md border border-input bg-background p-3 focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <p className="text-xs text-muted-foreground mt-1">
              Mỗi dòng 1 IMEI · Có thể paste nhiều từ Excel · Tự loại trùng
            </p>
          </div>
        ) : (
          <div>
            <label className="text-sm font-medium">Số lượng nhập</label>
            <Input
              type="number"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              placeholder="50"
              className="tabular w-32"
            />
            <p className="text-xs text-muted-foreground mt-1">
              Ví dụ: nhập 50 chiếc sạc Type-C
            </p>
          </div>
        )}
      </div>

      {/* Info card */}
      <div className="rounded-md bg-secondary/30 p-3 flex items-start gap-2 text-sm">
        <Info className="h-4 w-4 shrink-0 mt-0.5 text-muted-foreground" />
        <p className="text-muted-foreground">
          Sau khi tạo, sản phẩm sẽ xuất hiện ở <b>/products</b> và tồn kho tại{" "}
          <b>/inventory</b>.
          {hasImei
            ? " Mỗi IMEI sẽ có thể bán riêng qua POS."
            : " Số lượng sẽ giảm dần khi bán."}
        </p>
      </div>

      {/* 🆕 CẢNH BÁO TRÙNG TÊN */}
      {dups.length > 0 && (
        <DuplicateNameWarning
          duplicates={dups}
          pending={pending}
          forceLabel="Vẫn tạo mã mới"
          onCancel={() => setDups([])}
          onForce={() => submit(true)}
          onPick={(d) => router.push(`/products/${d.id}`)}
        />
      )}

      {/* Error + Success */}
      {error && (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-md border border-green-300 bg-green-50 p-3 text-sm text-green-700 font-semibold">
          {success}
        </div>
      )}

      {/* Buttons */}
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => router.push("/products")}
        >
          Huỷ
        </Button>
        <Button type="submit" size="lg" disabled={pending} className="flex-1">
          {pending ? "Đang tạo..." : "Tạo sản phẩm + Nhập lô"}
        </Button>
      </div>
    </form>
  )
}