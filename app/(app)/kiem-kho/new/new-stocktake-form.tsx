"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { createStocktake } from "@/actions/stocktake"
import { cn } from "@/lib/utils"
import { ArrowLeft, ClipboardCheck, Loader2, AlertTriangle } from "lucide-react"

export function NewStocktakeForm({
  branches,
  currentBranchId,
}: {
  branches: { id: string; name: string }[]
  currentBranchId: string
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [branchId, setBranchId] = useState(currentBranchId)
  const [note, setNote] = useState("")
  const [err, setErr] = useState("")

  function submit() {
    setErr("")
    start(async () => {
      const r: any = await createStocktake({ branchId, note: note.trim() || undefined })
      if (r?.error) return setErr(r.error)
      router.push(`/kiem-kho/${r.id}`)
    })
  }

  return (
    <div className="mx-auto max-w-xl space-y-4 p-4 md:p-6">
      <div className="flex items-center gap-2">
        <Link href="/kiem-kho" className="grid h-9 w-9 place-items-center rounded-full hover:bg-secondary">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold">
            <ClipboardCheck className="h-5 w-5 text-primary" /> Mở phiếu kiểm kho
          </h1>
          <p className="text-xs text-muted-foreground">
            Đếm lại toàn bộ máy đang có trong kho bằng cách quét IMEI
          </p>
        </div>
      </div>

      <Card className="p-4">
        <label className="text-xs font-semibold uppercase text-muted-foreground">
          Kiểm kho chi nhánh nào
        </label>
        <select
          value={branchId}
          onChange={(e) => setBranchId(e.target.value)}
          className="mt-1 h-11 w-full rounded-md border border-gray-300 bg-white px-3 text-sm"
        >
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>

        <label className="mt-3 block text-xs font-semibold uppercase text-muted-foreground">
          Ghi chú
        </label>
        <Input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="VD: kiểm định kỳ cuối tháng 7"
          className="mt-1 h-11"
        />
      </Card>

      <Card className="border-blue-200 bg-blue-50 p-4">
        <p className="text-sm font-bold text-blue-900">Trước khi bắt đầu</p>
        <ul className="mt-2 space-y-1 text-[13px] text-blue-900">
          <li>
            • Hệ thống sẽ <b>chụp lại danh sách máy ngay lúc này</b>. Máy bán
            trong lúc đang kiểm sẽ không bị tính là thiếu.
          </li>
          <li>
            • Đi quét từng máy trong kho. Quét xong máy nào là máy đó sáng xanh.
          </li>
          <li>
            • Chốt phiếu xong, hệ thống <b>chỉ báo cáo chênh lệch</b> — kho
            không bị sửa. Anh/chị xem rồi quyết từng máy.
          </li>
          <li>
            • Máy đang <b>chờ kỹ thuật kiểm</b> (thu cũ) không tính vào đợt này.
          </li>
        </ul>
      </Card>

      {err && (
        <p className="flex items-start gap-1.5 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {err}
        </p>
      )}

      <Button onClick={submit} disabled={pending} size="lg" className="w-full">
        {pending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ClipboardCheck className="mr-2 h-4 w-4" />}
        Bắt đầu kiểm kho
      </Button>
    </div>
  )
}
