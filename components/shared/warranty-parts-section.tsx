"use client"
// components/shared/warranty-parts-section.tsx  (FILE MỚI)
import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { SearchableSelect } from "@/components/shared/searchable-select"
import { addWarrantyPart, removeWarrantyPart } from "@/actions/warranty-parts"
import { formatVND, formatNumber, parseVND } from "@/lib/utils"
import { Wrench, Plus, Trash2 } from "lucide-react"

type Part = {
  id: string
  name: string
  qty: number
  costPrice: number
  productId: string | null
}
type StockPart = { id: string; name: string; sku: string; qty: number }

export function WarrantyPartsSection({
  warrantyId,
  parts,
  stockParts,
  canEdit,
}: {
  warrantyId: string
  parts: Part[]
  stockParts: StockPart[]
  canEdit: boolean
}) {
  const router = useRouter()
  const [mode, setMode] = useState<"stock" | "manual">("stock")
  const [productId, setProductId] = useState("")
  const [name, setName] = useState("")
  const [qty, setQty] = useState("1")
  const [cost, setCost] = useState("")
  const [msg, setMsg] = useState("")
  const [pending, start] = useTransition()

  const total = parts.reduce((s, p) => s + p.costPrice * p.qty, 0)

  function add() {
    setMsg("")
    const q = Math.max(1, parseInt(qty) || 1)
    const c = parseVND(cost)
    if (mode === "stock" && !productId) return setMsg("Chọn linh kiện từ kho")
    if (mode === "manual" && !name.trim()) return setMsg("Nhập tên linh kiện")
    start(async () => {
      const r: any = await addWarrantyPart({
        warrantyId,
        productId: mode === "stock" ? productId : undefined,
        name:
          mode === "stock"
            ? stockParts.find((s) => s.id === productId)?.name || ""
            : name.trim(),
        qty: q,
        costPrice: c,
      })
      if (r.error) return setMsg(r.error)
      setProductId("")
      setName("")
      setQty("1")
      setCost("")
      router.refresh()
    })
  }

  function remove(id: string) {
    setMsg("")
    start(async () => {
      const r: any = await removeWarrantyPart(id)
      if (r.error) setMsg(r.error)
      else router.refresh()
    })
  }

  return (
    <Card className="p-6 mb-4">
      <div className="mb-3 flex items-center gap-2">
        <Wrench className="h-4 w-4 text-primary" />
        <h2 className="font-semibold">Linh kiện đã dùng</h2>
      </div>

      {parts.length > 0 ? (
        <div className="mb-3 divide-y rounded-md border">
          {parts.map((p) => (
            <div
              key={p.id}
              className="flex items-center justify-between px-3 py-2 text-sm"
            >
              <div>
                <span className="font-medium">{p.name}</span>
                {p.productId ? (
                  <span className="ml-2 text-xs text-green-700">(từ kho)</span>
                ) : (
                  <span className="ml-2 text-xs text-muted-foreground">(lẻ)</span>
                )}
                <span className="ml-2 text-muted-foreground">× {p.qty}</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="tabular">{formatVND(p.costPrice * p.qty)}</span>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => remove(p.id)}
                    disabled={pending}
                    className="text-destructive hover:opacity-70"
                    aria-label="Xoá linh kiện"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
          <div className="flex justify-between px-3 py-2 text-sm font-semibold">
            <span>Tổng giá vốn linh kiện</span>
            <span>{formatVND(total)}</span>
          </div>
        </div>
      ) : (
        <p className="mb-3 text-sm text-muted-foreground">Chưa có linh kiện nào.</p>
      )}

      {canEdit && (
        <div className="rounded-md border bg-secondary/20 p-3">
          <div className="mb-2 flex gap-1">
            <button
              type="button"
              onClick={() => setMode("stock")}
              className={`rounded px-3 py-1 text-xs font-medium ${
                mode === "stock"
                  ? "bg-primary text-primary-foreground"
                  : "border bg-white"
              }`}
            >
              Từ kho (trừ tồn)
            </button>
            <button
              type="button"
              onClick={() => setMode("manual")}
              className={`rounded px-3 py-1 text-xs font-medium ${
                mode === "manual"
                  ? "bg-primary text-primary-foreground"
                  : "border bg-white"
              }`}
            >
              Lẻ (mua ngoài)
            </button>
          </div>

          <div className="flex flex-wrap items-end gap-2">
            {mode === "stock" ? (
              <div className="min-w-[220px] flex-1">
                <SearchableSelect
                  value={productId}
                  onChange={setProductId}
                  placeholder="Chọn linh kiện trong kho..."
                  options={stockParts.map((s) => ({
                    value: s.id,
                    label: s.name,
                    sub: `${s.sku} · còn ${s.qty}`,
                  }))}
                />
              </div>
            ) : (
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Tên linh kiện (VD: màn iP11)"
                className="min-w-[200px] flex-1"
              />
            )}
            <div className="w-16">
              <label className="block text-[11px] text-muted-foreground">SL</label>
              <Input
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                inputMode="numeric"
                className="h-9"
              />
            </div>
            <div className="w-32">
              <label className="block text-[11px] text-muted-foreground">
                Giá vốn/cái
              </label>
              <Input
                value={cost ? formatNumber(parseVND(cost)) : ""}
                onChange={(e) => setCost(e.target.value)}
                placeholder="0"
                inputMode="numeric"
                className="h-9"
              />
            </div>
            <Button type="button" onClick={add} disabled={pending}>
              <Plus className="mr-1 h-4 w-4" /> Thêm
            </Button>
          </div>
          {msg && <p className="mt-2 text-xs text-destructive">{msg}</p>}
        </div>
      )}
    </Card>
  )
}