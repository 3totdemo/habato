"use client"

import { useEffect, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { updateRepairMeta, getRepairPlaces } from "@/actions/warranty"
import {
  REPAIR_TYPES,
  DEFAULT_REPAIR_PLACES,
  repairPlaceCls,
  repairTypeMeta,
} from "@/lib/repair-meta"
import { cn } from "@/lib/utils"
import { Pencil, Loader2, Check } from "lucide-react"

/**
 * ============================================================================
 * SỬA PHÂN LOẠI / NƠI SỬA NGAY TRÊN PHIẾU
 * ----------------------------------------------------------------------------
 * Thực tế thợ nhận máy hay đổi giữa chừng: giao A Vương nhưng A Tiến làm.
 * Hoặc lúc nhận ghi "Sửa khách lẻ", chẩn đoán xong mới biết máy shop bán còn
 * hạn bảo hành. Không sửa lại được thì cuối tháng lọc ra số liệu sai hết.
 * ============================================================================
 */
export function RepairMetaForm({
  warrantyId,
  repairType,
  repairPlace,
}: {
  warrantyId: string
  repairType: string | null
  repairPlace: string | null
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [edit, setEdit] = useState(false)
  const [type, setType] = useState(repairType ?? "")
  const [place, setPlace] = useState(repairPlace ?? "")
  const [places, setPlaces] = useState<string[]>(DEFAULT_REPAIR_PLACES)
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    if (!edit) return
    getRepairPlaces().then((list) => {
      if (list?.length) {
        setPlaces(Array.from(new Set([...list, ...DEFAULT_REPAIR_PLACES])))
      }
    })
  }, [edit])

  function save() {
    setMsg(null)
    start(async () => {
      const r: any = await updateRepairMeta({
        id: warrantyId,
        repairType: type || null,
        repairPlace: place || null,
      })
      if (r?.error) return setMsg(r.error)
      setEdit(false)
      router.refresh()
    })
  }

  const meta = repairTypeMeta(repairType)

  if (!edit) {
    return (
      <Card className="mb-4 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase text-muted-foreground">
            Phân loại · Nơi sửa
          </span>

          {meta ? (
            <span
              className={cn(
                "rounded-full border px-2 py-0.5 text-[11px] font-bold",
                meta.cls
              )}
            >
              {meta.label}
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">chưa phân loại</span>
          )}

          {repairPlace ? (
            <span
              className={cn(
                "rounded-full border px-2 py-0.5 text-[11px] font-bold",
                repairPlaceCls(repairPlace)
              )}
            >
              {repairPlace}
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">chưa ghi nơi sửa</span>
          )}

          <Button
            size="sm"
            variant="outline"
            className="ml-auto"
            onClick={() => setEdit(true)}
          >
            <Pencil className="mr-1 h-3.5 w-3.5" /> Sửa
          </Button>
        </div>
      </Card>
    )
  }

  return (
    <Card className="mb-4 border-primary/40 bg-primary/5 p-4">
      <p className="mb-3 text-sm font-semibold">Sửa phân loại &amp; nơi sửa</p>

      <label className="text-xs font-semibold uppercase text-muted-foreground">
        Phân loại phiếu
      </label>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {REPAIR_TYPES.map((t) => {
          const on = type === t.key
          return (
            <button
              key={t.key}
              type="button"
              title={t.hint}
              onClick={() => setType(on ? "" : t.key)}
              className={cn(
                "rounded-lg border-2 px-3 py-2 text-xs font-bold transition",
                on
                  ? `${t.cls} ring-2 ring-primary/40`
                  : "border-gray-200 bg-white text-gray-600"
              )}
            >
              {t.label}
            </button>
          )
        })}
      </div>

      <label className="mt-4 block text-xs font-semibold uppercase text-muted-foreground">
        Nơi sửa / Thợ nhận máy
      </label>
      <Input
        value={place}
        onChange={(e) => setPlace(e.target.value)}
        placeholder="VD: A Vương sửa"
        className="mt-1"
      />
      <div className="mt-2 flex flex-wrap gap-1.5">
        {places.map((x) => {
          const on = place.trim().toLowerCase() === x.trim().toLowerCase()
          return (
            <button
              key={x}
              type="button"
              onClick={() => setPlace(on ? "" : x)}
              className={cn(
                "rounded-full border-2 px-3 py-1 text-xs font-bold transition",
                on
                  ? `${repairPlaceCls(x)} ring-2 ring-primary/50`
                  : `${repairPlaceCls(x)} opacity-60`
              )}
            >
              {x}
            </button>
          )
        })}
      </div>

      {msg && (
        <p className="mt-2 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {msg}
        </p>
      )}

      <div className="mt-3 flex gap-2">
        <Button onClick={save} disabled={pending}>
          {pending ? (
            <Loader2 className="mr-1 h-4 w-4 animate-spin" />
          ) : (
            <Check className="mr-1 h-4 w-4" />
          )}
          Lưu
        </Button>
        <Button variant="outline" onClick={() => setEdit(false)} disabled={pending}>
          Huỷ
        </Button>
      </div>
    </Card>
  )
}
