"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { approveTradeInQC, cancelTradeIn } from "@/actions/trade-in"
import { SearchableSelect } from "@/components/shared/searchable-select"
import { formatVND, formatNumber, parseVND, cn } from "@/lib/utils"
import { Loader2, Check, AlertTriangle, Wrench } from "lucide-react"

/**
 * KỸ THUẬT KIỂM XONG → MỞ BÁN
 *
 * 🔴 Ô "chi phí đã bỏ ra" là quan trọng nhất màn này.
 *    Thu 5tr, sửa 800k thì giá vốn thật 5,8tr. Bỏ trống ô này là mỗi con máy
 *    cũ đều báo lãi cao hơn thực tế đúng bằng tiền đã sửa — và không ai phát
 *    hiện vì con số vẫn "trông hợp lý".
 */
export function QcForm({
  id,
  code,
  deviceName,
  quotedPrice,
  condition,
  needProduct,
  products,
}: {
  id: string
  code: string
  deviceName: string
  quotedPrice: number
  condition: string | null
  /** 🆕 Máy đang nằm ở kho tạm "chờ phân loại" — phải xếp model trước khi mở bán */
  needProduct?: boolean
  products?: { id: string; name: string; sku: string }[]
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [open, setOpen] = useState(false)
  const [repairCost, setRepairCost] = useState("")
  const [newCondition, setNewCondition] = useState(condition ?? "")
  const [salePrice, setSalePrice] = useState("")
  const [qcNote, setQcNote] = useState("")
  const [productId, setProductId] = useState("")
  const [err, setErr] = useState("")

  const repair = parseVND(repairCost)
  const giaVon = quotedPrice + repair
  const ban = parseVND(salePrice)
  const lai = ban > 0 ? ban - giaVon : 0

  function submit() {
    setErr("")
    start(async () => {
      if (needProduct && !productId) {
        return setErr("Chọn model để xếp máy — máy đang ở mục chờ phân loại")
      }
      const r: any = await approveTradeInQC({
        id,
        productId: productId || undefined,
        repairCost: repair,
        condition: newCondition.trim() || undefined,
        salePrice: ban || undefined,
        qcNote: qcNote.trim() || undefined,
      })
      if (r?.error) return setErr(r.error)
      setOpen(false)
      router.refresh()
    })
  }

  function doCancel() {
    const reason = window.prompt(
      `Huỷ phiếu thu cũ ${code}\n\n` +
        `Dùng khi thu nhầm hoặc khách đổi ý lấy lại máy.\n` +
        `Máy sẽ bị gỡ khỏi kho.\n\nNhập lý do:`
    )
    if (!reason?.trim()) return
    start(async () => {
      const r: any = await cancelTradeIn({ id, reason: reason.trim() })
      if (r?.error) return setErr(r.error)
      router.refresh()
    })
  }

  if (!open) {
    return (
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" onClick={() => setOpen(true)}>
          <Wrench className="mr-1 h-3.5 w-3.5" /> Kiểm xong — mở bán
        </Button>
        <Button size="sm" variant="outline" onClick={doCancel} disabled={pending}>
          Huỷ phiếu
        </Button>
      </div>
    )
  }

  return (
    <Card className="mt-3 border-primary/40 bg-primary/5 p-4">
      <p className="mb-1 text-sm font-bold">Kỹ thuật kiểm xong · {deviceName}</p>
      <p className="mb-3 text-[11px] text-muted-foreground">
        Giá thu <b>{formatVND(quotedPrice)}</b>. Nhập chi phí đã bỏ ra để máy
        bán được — hệ thống cộng vào giá vốn.
      </p>

      {/* 🆕 Máy chưa phân loại → xếp model tại đây.
          Nhân viên bán hàng không có quyền tạo mã sản phẩm, nên lúc thu họ
          để trống. Kho/Quản lý có quyền, xếp ở bước này là đúng người. */}
      {needProduct && (
        <div className="mb-3 rounded-md border-2 border-amber-400 bg-amber-50 p-3">
          <label className="text-xs font-bold uppercase text-amber-900">
            Xếp vào model <span className="text-red-600">*</span>
          </label>
          <div className="mt-1">
            <SearchableSelect
              value={productId}
              onChange={setProductId}
              placeholder="Gõ tên model để tìm..."
              options={(products ?? []).map((p) => ({
                value: p.id,
                label: p.name,
                sub: p.sku,
              }))}
            />
          </div>
          <p className="mt-1 text-[11px] text-amber-900">
            Máy đang ở mục <b>&ldquo;Máy cũ chờ phân loại&rdquo;</b>. Chọn model
            để máy hiện đúng chỗ khi bán lại. Chưa có model phù hợp thì tạo ở
            trang Hàng hoá trước.
          </p>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="text-xs font-semibold uppercase text-muted-foreground">
            Chi phí đã sửa / làm đẹp
          </label>
          <Input
            value={repairCost ? formatNumber(parseVND(repairCost)) : ""}
            onChange={(e) => setRepairCost(e.target.value)}
            placeholder="0 — không sửa gì"
            inputMode="numeric"
            className="mt-1 h-11 text-right tabular"
          />
        </div>
        <div>
          <label className="text-xs font-semibold uppercase text-emerald-700">
            Giá bán dự kiến
          </label>
          <Input
            value={salePrice ? formatNumber(parseVND(salePrice)) : ""}
            onChange={(e) => setSalePrice(e.target.value)}
            placeholder="điền sau cũng được"
            inputMode="numeric"
            className="mt-1 h-11 border-emerald-300 text-right tabular"
          />
        </div>
      </div>

      <div className="mt-2 rounded-md bg-background px-3 py-2 text-sm">
        Giá vốn thật ={" "}
        <b className="text-primary">{formatVND(giaVon)}</b>
        {repair > 0 && (
          <span className="text-[11px] text-muted-foreground">
            {" "}
            ({formatVND(quotedPrice)} thu + {formatVND(repair)} sửa)
          </span>
        )}
        {ban > 0 && (
          <>
            {" · "}lãi dự kiến{" "}
            <b className={lai > 0 ? "text-emerald-700" : "text-red-600"}>
              {formatVND(lai)}
            </b>
          </>
        )}
      </div>

      <label className="mt-3 block text-xs font-semibold uppercase text-muted-foreground">
        Tình trạng sau khi kiểm
      </label>
      <Input
        value={newCondition}
        onChange={(e) => setNewCondition(e.target.value)}
        placeholder="VD: Zin All · HT 98% · đã thay pin mới"
        className="mt-1 h-11"
      />

      <label className="mt-3 block text-xs font-semibold uppercase text-muted-foreground">
        Ghi chú kỹ thuật
      </label>
      <Input
        value={qcNote}
        onChange={(e) => setQcNote(e.target.value)}
        placeholder="VD: test pin 89%, camera ok, loa rè nhẹ"
        className="mt-1 h-11"
      />

      {err && (
        <p className="mt-2 flex items-start gap-1.5 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {err}
        </p>
      )}

      <div className="mt-3 flex gap-2">
        <Button onClick={submit} disabled={pending} className="flex-1" size="lg">
          {pending ? (
            <Loader2 className="mr-1 h-4 w-4 animate-spin" />
          ) : (
            <Check className="mr-1 h-4 w-4" />
          )}
          Mở bán · giá vốn {formatVND(giaVon)}
        </Button>
        <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
          Huỷ
        </Button>
      </div>
    </Card>
  )
}
