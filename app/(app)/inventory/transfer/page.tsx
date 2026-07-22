"use client"
// app/(app)/inventory/transfer/page.tsx  — CHUYỂN KHO GỘP (1 FILE DUY NHẤT)
// Máy (IMEI/serial) + phụ kiện tìm chung 1 ô → giỏ → chuyển. Tự lấy chi nhánh.
import { useState, useEffect, useMemo, useTransition } from "react"
import Link from "next/link"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { SearchableSelect } from "@/components/shared/searchable-select"
import { getMyBranches, getCurrentBranch } from "@/actions/branch"
import {
  getBranchTransferables,
  transferUnits,
  transferAccessory,
} from "@/actions/inventory"
import {
  ArrowLeft,
  ArrowRightLeft,
  CheckCircle2,
  Trash2,
  Smartphone,
  Package,
} from "lucide-react"

type Branch = { id: string; name: string }
type Unit = { id: string; imei: string; name: string; sku: string }
type Acc = { id: string; name: string; sku: string; qty: number }
type CartItem =
  | { kind: "unit"; id: string; name: string; imei: string }
  | { kind: "acc"; id: string; name: string; qty: number; maxQty: number }

export default function TransferPage() {
  const [branches, setBranches] = useState<Branch[]>([])
  const [fromId, setFromId] = useState("")
  const [toId, setToId] = useState("")
  const [units, setUnits] = useState<Unit[]>([])
  const [accs, setAccs] = useState<Acc[]>([])
  const [loading, setLoading] = useState(false)
  const [cart, setCart] = useState<CartItem[]>([])
  const [note, setNote] = useState("")
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  )
  const [pending, start] = useTransition()

  // Nạp chi nhánh khi mở trang
  useEffect(() => {
    ;(async () => {
      try {
        const [bs, cur]: any = await Promise.all([
          getMyBranches(),
          getCurrentBranch(),
        ])
        const list: Branch[] = bs || []
        setBranches(list)
        const from = cur?.id || list[0]?.id || ""
        setFromId(from)
        setToId(list.find((b) => b.id !== from)?.id || "")
      } catch (e: any) {
        setMsg({ type: "err", text: "Lỗi tải chi nhánh: " + (e?.message || e) })
      }
    })()
  }, [])

  function loadFrom(id: string) {
    if (!id) return
    setLoading(true)
    getBranchTransferables(id)
      .then((r: any) => {
        setUnits(r.units || [])
        setAccs(r.accessories || [])
      })
      .catch((e: any) =>
        setMsg({ type: "err", text: "Lỗi tải hàng: " + (e?.message || String(e)) })
      )
      .finally(() => setLoading(false))
  }

  // Nạp hàng của kho GỬI mỗi khi đổi
  useEffect(() => {
    setCart([])
    loadFrom(fromId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromId])

  const branchName = (id: string) =>
    branches.find((b) => b.id === id)?.name || "?"

  const options = useMemo(
    () => [
      ...units.map((u) => ({
        value: `u:${u.id}`,
        label: u.name,
        sub: `📱 Máy · ${u.imei}`,
      })),
      ...accs.map((a) => ({
        value: `a:${a.id}`,
        label: a.name,
        sub: `🎧 Phụ kiện · còn ${a.qty}`,
      })),
    ],
    [units, accs]
  )

  function addToCart(val: string) {
    if (!val) return
    const [kind, id] = val.split(":")
    if (kind === "u") {
      if (cart.some((c) => c.kind === "unit" && c.id === id)) return
      const u = units.find((x) => x.id === id)
      if (!u) return
      setCart((c) => [...c, { kind: "unit", id: u.id, name: u.name, imei: u.imei }])
    } else {
      if (cart.some((c) => c.kind === "acc" && c.id === id)) return
      const a = accs.find((x) => x.id === id)
      if (!a) return
      setCart((c) => [
        ...c,
        { kind: "acc", id: a.id, name: a.name, qty: 1, maxQty: a.qty },
      ])
    }
    setMsg(null)
  }

  function removeCart(idx: number) {
    setCart((c) => c.filter((_, i) => i !== idx))
  }

  function setAccQty(idx: number, q: number) {
    setCart((c) =>
      c.map((it, i) =>
        i === idx && it.kind === "acc"
          ? { ...it, qty: Math.max(1, Math.min(it.maxQty, q || 1)) }
          : it
      )
    )
  }

  function submit() {
    setMsg(null)
    if (!toId) return setMsg({ type: "err", text: "Chọn kho nhận" })
    if (fromId === toId)
      return setMsg({ type: "err", text: "Kho gửi và kho nhận phải khác nhau" })
    if (cart.length === 0)
      return setMsg({ type: "err", text: "Chưa chọn hàng nào để chuyển" })

    const unitIds = cart.filter((c) => c.kind === "unit").map((c) => c.id)
    const accItems = cart.filter((c) => c.kind === "acc") as Extract<
      CartItem,
      { kind: "acc" }
    >[]

    start(async () => {
      const errors: string[] = []
      if (unitIds.length > 0) {
        const r: any = await transferUnits({
          unitIds,
          fromBranchId: fromId,
          toBranchId: toId,
          note: note.trim() || undefined,
        })
        if (r.error) errors.push("Máy: " + r.error)
      }
      for (const a of accItems) {
        const r: any = await transferAccessory({
          productId: a.id,
          fromBranchId: fromId,
          toBranchId: toId,
          qty: a.qty,
          note: note.trim() || undefined,
        })
        if (r.error) errors.push(`${a.name}: ${r.error}`)
      }
      if (errors.length > 0)
        return setMsg({ type: "err", text: errors.join(" · ") })
      setMsg({
        type: "ok",
        text: `Đã chuyển ${cart.length} mục sang ${branchName(toId)}.`,
      })
      setCart([])
      setNote("")
      loadFrom(fromId)
    })
  }

  return (
    <div className="p-6 max-w-2xl mx-auto">
      <div className="mb-6 flex items-center gap-3">
        <Button asChild variant="ghost" size="icon">
          <Link href="/inventory">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div>
          <h1 className="text-2xl font-bold">Chuyển kho</h1>
          <p className="text-sm text-muted-foreground">
            Chuyển máy & phụ kiện giữa 2 chi nhánh — tìm chung 1 ô
          </p>
        </div>
      </div>

      <Card className="p-5 space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold uppercase text-muted-foreground">
              Kho GỬI
            </label>
            <select
              value={fromId}
              onChange={(e) => setFromId(e.target.value)}
              className="mt-1 h-10 w-full rounded-md border border-gray-300 bg-white px-3 text-sm"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold uppercase text-muted-foreground">
              Kho NHẬN
            </label>
            <select
              value={toId}
              onChange={(e) => setToId(e.target.value)}
              className="mt-1 h-10 w-full rounded-md border border-gray-300 bg-white px-3 text-sm"
            >
              <option value="">— Chọn kho nhận —</option>
              {branches
                .filter((b) => b.id !== fromId)
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
            </select>
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold uppercase text-muted-foreground">
            Chọn hàng cần chuyển
          </label>
          <p className="mb-1 text-xs text-muted-foreground">
            Gõ tên / IMEI / serial để tìm MÁY, hoặc gõ tên để tìm PHỤ KIỆN (ở kho gửi).
          </p>
          {loading ? (
            <p className="text-sm text-muted-foreground">Đang tải hàng kho gửi...</p>
          ) : options.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Kho gửi không có hàng nào còn tồn.
            </p>
          ) : (
            <SearchableSelect
              value=""
              onChange={addToCart}
              placeholder="Gõ tên máy / IMEI / serial / tên phụ kiện..."
              options={options}
            />
          )}
        </div>

        {cart.length > 0 && (
          <div className="rounded-md border">
            <div className="border-b bg-secondary/30 px-3 py-2 text-xs font-semibold uppercase text-muted-foreground">
              Sẽ chuyển ({cart.length} mục)
            </div>
            {cart.map((it, idx) => (
              <div
                key={`${it.kind}-${it.id}-${idx}`}
                className="flex items-center justify-between gap-2 border-b px-3 py-2 text-sm last:border-b-0"
              >
                <div className="flex items-center gap-2">
                  {it.kind === "unit" ? (
                    <Smartphone className="h-4 w-4 text-blue-600" />
                  ) : (
                    <Package className="h-4 w-4 text-amber-600" />
                  )}
                  <div>
                    <p className="font-medium">{it.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {it.kind === "unit"
                        ? it.imei
                        : `Phụ kiện · tối đa ${it.maxQty}`}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {it.kind === "acc" && (
                    <Input
                      value={it.qty}
                      onChange={(e) =>
                        setAccQty(idx, parseInt(e.target.value) || 1)
                      }
                      inputMode="numeric"
                      className="h-8 w-16 text-center"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => removeCart(idx)}
                    className="text-destructive hover:opacity-70"
                    aria-label="Bỏ"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div>
          <label className="text-xs font-semibold uppercase text-muted-foreground">
            Ghi chú (không bắt buộc)
          </label>
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="VD: chuyển bổ sung cho Shop 2 do khách đặt"
            className="mt-1"
          />
        </div>

        {msg && (
          <p
            className={`rounded-md px-3 py-2 text-sm ${
              msg.type === "ok"
                ? "bg-green-50 text-green-700"
                : "bg-destructive/10 text-destructive"
            }`}
          >
            {msg.type === "ok" ? (
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="h-4 w-4" /> {msg.text}
              </span>
            ) : (
              msg.text
            )}
          </p>
        )}

        <Button
          type="button"
          size="lg"
          className="w-full"
          disabled={pending || cart.length === 0 || !toId}
          onClick={submit}
        >
          <ArrowRightLeft className="mr-2 h-4 w-4" />
          {pending
            ? "Đang chuyển..."
            : toId
            ? `Chuyển ${cart.length || ""} mục sang ${branchName(toId)}`
            : "Chuyển kho"}
        </Button>
      </Card>
    </div>
  )
}