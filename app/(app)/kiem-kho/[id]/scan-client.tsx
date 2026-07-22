"use client"

import { useState, useRef, useTransition, useEffect } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { scanStocktakeItem, undoScan, completeStocktake } from "@/actions/stocktake"
import { BarcodeScanner } from "@/components/shared/barcode-scanner"
import { formatVND, cn } from "@/lib/utils"
import {
  Camera, Check, X, AlertTriangle, Loader2, PackageCheck,
  ScanLine, Undo2,
} from "lucide-react"

/**
 * ============================================================================
 * MÀN QUÉT KIỂM KHO
 * ----------------------------------------------------------------------------
 * Thiết kế cho người ĐANG ĐI TRONG KHO, cầm điện thoại một tay:
 *   • Ô nhập luôn được focus — quét xong là sẵn sàng quét tiếp, không phải bấm
 *   • Phản hồi TỨC THÌ bằng màu + chữ to: xanh = khớp, cam = máy lạ
 *   • Thanh tiến độ luôn thấy: còn bao nhiêu máy chưa quét
 *   • Nút camera to, đặt ngay cạnh ô nhập
 *
 * Không có bảng, không có menu lồng nhau. Một việc duy nhất: quét.
 * ============================================================================
 */

type Feedback = {
  kind: "FOUND" | "EXTRA" | "DUPLICATE" | "ERROR"
  message: string
  deviceName?: string | null
  imei: string
} | null

export function ScanClient({
  id,
  code,
  branchName,
  expectedCount,
  initialFound,
  initialMissing,
  initialExtra,
}: {
  id: string
  code: string
  branchName: string
  expectedCount: number
  initialFound: any[]
  initialMissing: any[]
  initialExtra: any[]
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const inputRef = useRef<HTMLInputElement>(null)

  const [imei, setImei] = useState("")
  const [showCam, setShowCam] = useState(false)
  const [fb, setFb] = useState<Feedback>(null)
  const [found, setFound] = useState(initialFound)
  const [missing, setMissing] = useState(initialMissing)
  const [extra, setExtra] = useState(initialExtra)
  const [done, setDone] = useState<any>(null)

  // Luôn giữ con trỏ ở ô nhập — quét liên tục không cần bấm
  useEffect(() => {
    inputRef.current?.focus()
  }, [fb])

  const scanned = found.length
  const total = expectedCount
  const pct = total > 0 ? Math.round((scanned / total) * 100) : 0

  function handleScan(raw: string) {
    const v = raw.replace(/\s/g, "").toUpperCase()
    if (v.length < 6) return
    setImei("")

    start(async () => {
      const r: any = await scanStocktakeItem({ stocktakeId: id, imei: v })
      if (r?.error) {
        setFb({ kind: "ERROR", message: r.error, imei: v })
        return
      }
      setFb({ kind: r.kind, message: r.message, deviceName: r.deviceName, imei: v })

      // Cập nhật ngay trên màn, khỏi tải lại trang
      if (r.kind === "FOUND") {
        const m = missing.find((x) => x.imei === v)
        if (m) {
          setMissing((p) => p.filter((x) => x.imei !== v))
          setFound((p) => [{ ...m, scannedAt: new Date() }, ...p])
        }
      } else if (r.kind === "EXTRA") {
        setExtra((p) =>
          p.some((x) => x.imei === v)
            ? p
            : [{ imei: v, deviceName: r.deviceName, note: r.message, costPrice: 0 }, ...p]
        )
      }
    })
  }

  function handleUndo(v: string) {
    start(async () => {
      const r: any = await undoScan({ stocktakeId: id, imei: v })
      if (r?.error) return
      const f = found.find((x) => x.imei === v)
      if (f) {
        setFound((p) => p.filter((x) => x.imei !== v))
        setMissing((p) => [{ ...f, scannedAt: null }, ...p])
      }
      setExtra((p) => p.filter((x) => x.imei !== v))
      setFb(null)
    })
  }

  function handleComplete() {
    if (
      !window.confirm(
        `Chốt phiếu kiểm ${code}?\n\n` +
          `Đã quét: ${found.length}/${total}\n` +
          `Thiếu: ${missing.length} máy\n` +
          `Thừa: ${extra.length} máy\n\n` +
          `⚠️ Chốt xong KHÔNG quét thêm được.\n` +
          `Kho KHÔNG bị sửa — chỉ ghi lại chênh lệch để chủ shop quyết.`
      )
    )
      return
    start(async () => {
      const r: any = await completeStocktake({ id })
      if (r?.error) return alert(r.error)
      setDone(r)
      router.refresh()
    })
  }

  if (done) {
    return (
      <Card className="p-6 text-center">
        <PackageCheck className="mx-auto mb-2 h-10 w-10 text-emerald-600" />
        <p className="text-lg font-bold">Đã chốt phiếu {code}</p>
        <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
          <div className="rounded-lg bg-emerald-50 p-2">
            <p className="text-xs text-emerald-800">Khớp</p>
            <p className="text-xl font-bold text-emerald-700">{done.found}</p>
          </div>
          <div className="rounded-lg bg-red-50 p-2">
            <p className="text-xs text-red-800">Thiếu</p>
            <p className="text-xl font-bold text-red-700">{done.missing}</p>
          </div>
          <div className="rounded-lg bg-amber-50 p-2">
            <p className="text-xs text-amber-800">Thừa</p>
            <p className="text-xl font-bold text-amber-700">{done.extra}</p>
          </div>
        </div>
        {done.tienThieu > 0 && (
          <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">
            Giá trị hàng thiếu: {formatVND(done.tienThieu)}
          </p>
        )}
        <Button asChild className="mt-4 w-full" size="lg">
          <Link href={`/kiem-kho/${id}`}>Xem chi tiết chênh lệch</Link>
        </Button>
      </Card>
    )
  }

  return (
    <div className="space-y-3">
      {/* Tiến độ — luôn nhìn thấy */}
      <Card className="p-4">
        <div className="mb-1 flex items-center justify-between">
          <span className="text-sm font-medium">
            Đã quét <b className="text-primary">{scanned}</b> / {total} máy
          </span>
          <span className="text-sm font-bold tabular">{pct}%</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-secondary">
          <div
            className="h-full rounded-full bg-primary transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="mt-2 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">
            Khớp {found.length}
          </span>
          <span className="rounded-full bg-red-100 px-2 py-0.5 font-semibold text-red-700">
            Chưa quét {missing.length}
          </span>
          {extra.length > 0 && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
              Máy lạ {extra.length}
            </span>
          )}
        </div>
      </Card>

      {/* Ô quét — to, luôn focus */}
      <Card className="border-2 border-primary/40 p-4">
        <label className="flex items-center gap-1.5 text-xs font-bold uppercase text-muted-foreground">
          <ScanLine className="h-4 w-4" /> Quét hoặc gõ IMEI
        </label>
        <div className="mt-2 flex gap-2">
          <input
            ref={inputRef}
            value={imei}
            onChange={(e) => setImei(e.target.value.toUpperCase())}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault()
                handleScan(imei)
              }
            }}
            placeholder="Quét máy quét mã hoặc gõ tay rồi Enter"
            className="h-14 flex-1 rounded-lg border-2 border-gray-300 px-3 font-mono text-lg"
            autoFocus
            inputMode="numeric"
          />
          <button
            type="button"
            onClick={() => setShowCam(true)}
            className="grid h-14 w-14 shrink-0 place-items-center rounded-lg border-2 border-primary bg-primary/10 text-primary"
            aria-label="Quét bằng camera"
          >
            <Camera className="h-6 w-6" />
          </button>
        </div>

        {/* Phản hồi tức thì */}
        {fb && (
          <div
            className={cn(
              "mt-3 flex items-start gap-2 rounded-lg border-2 p-3",
              fb.kind === "FOUND" && "border-emerald-500 bg-emerald-50",
              fb.kind === "EXTRA" && "border-amber-500 bg-amber-50",
              fb.kind === "DUPLICATE" && "border-blue-400 bg-blue-50",
              fb.kind === "ERROR" && "border-red-500 bg-red-50"
            )}
          >
            {fb.kind === "FOUND" ? (
              <Check className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700" />
            ) : (
              <AlertTriangle
                className={cn(
                  "mt-0.5 h-6 w-6 shrink-0",
                  fb.kind === "EXTRA" && "text-amber-700",
                  fb.kind === "DUPLICATE" && "text-blue-700",
                  fb.kind === "ERROR" && "text-red-700"
                )}
              />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-lg font-bold leading-tight">
                {fb.kind === "FOUND" && "✓ KHỚP"}
                {fb.kind === "EXTRA" && "⚠ MÁY LẠ"}
                {fb.kind === "DUPLICATE" && "Đã quét rồi"}
                {fb.kind === "ERROR" && "Lỗi"}
              </p>
              {fb.deviceName && (
                <p className="text-sm font-medium">{fb.deviceName}</p>
              )}
              <p className="font-mono text-[11px] text-muted-foreground">{fb.imei}</p>
              <p className="text-xs">{fb.message}</p>
            </div>
            {(fb.kind === "FOUND" || fb.kind === "EXTRA") && (
              <button
                type="button"
                onClick={() => handleUndo(fb.imei)}
                className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-white"
              >
                <Undo2 className="mr-1 inline h-3 w-3" /> Bỏ
              </button>
            )}
          </div>
        )}
        {pending && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" /> Đang xử lý…
          </p>
        )}
      </Card>

      {/* Danh sách chưa quét — để biết còn thiếu máy nào */}
      {missing.length > 0 && (
        <Card className="p-4">
          <p className="mb-2 text-sm font-bold text-red-700">
            Còn {missing.length} máy chưa quét
          </p>
          <div className="max-h-64 space-y-1 overflow-y-auto">
            {missing.slice(0, 60).map((m) => (
              <div key={m.imei} className="rounded-md border p-2 text-xs">
                <p className="font-medium">{m.deviceName ?? "—"}</p>
                <p className="font-mono text-[11px] text-muted-foreground">{m.imei}</p>
              </div>
            ))}
            {missing.length > 60 && (
              <p className="py-2 text-center text-[11px] text-muted-foreground">
                …và {missing.length - 60} máy nữa
              </p>
            )}
          </div>
        </Card>
      )}

      {/* Máy lạ */}
      {extra.length > 0 && (
        <Card className="border-amber-300 bg-amber-50/50 p-4">
          <p className="mb-2 text-sm font-bold text-amber-900">
            {extra.length} máy lạ — quét thấy nhưng hệ thống không có ở kho này
          </p>
          <div className="space-y-1">
            {extra.map((e) => (
              <div key={e.imei} className="rounded-md border border-amber-200 bg-white p-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium">{e.deviceName ?? "Không rõ máy gì"}</p>
                    <p className="font-mono text-[11px] text-muted-foreground">{e.imei}</p>
                    {e.note && <p className="text-[11px] text-amber-800">{e.note}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleUndo(e.imei)}
                    className="shrink-0 rounded px-2 py-1 text-[11px] text-muted-foreground"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Chốt phiếu — dính đáy trên điện thoại */}
      <div
        className="sticky bottom-0 -mx-4 border-t bg-background p-4 md:static md:mx-0 md:border-0 md:p-0"
        style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
      >
        <Button onClick={handleComplete} disabled={pending} size="lg" className="w-full">
          <PackageCheck className="mr-1 h-5 w-5" />
          Chốt phiếu kiểm · {found.length}/{total}
        </Button>
        <p className="mt-1.5 text-center text-[11px] text-muted-foreground">
          Chốt xong <b>kho không bị sửa</b> — chỉ ghi lại chênh lệch để chủ shop quyết.
        </p>
      </div>

      {showCam && (
        <BarcodeScanner
          onDetected={(v: string) => {
            setShowCam(false)
            handleScan(v)
          }}
          onClose={() => setShowCam(false)}
        />
      )}
    </div>
  )
}
