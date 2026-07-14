"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { completeCareTask, skipCareTask } from "@/actions/care"
import { CARE_META, SUGGESTED_CHANNEL, OUTCOME_META } from "@/lib/care-script"
import type { CareType } from "@/lib/care-script"
import { SEGMENT_META } from "@/lib/customer-segment"
import { formatVND } from "@/lib/utils"
import {
  Phone,
  MessageCircle,
  Copy,
  Check,
  X,
  PartyPopper,
  ChevronRight,
} from "lucide-react"

type Task = {
  id: string
  type: string
  priority: number
  context: string
  dueDate: Date
  daysWaiting: number
  customer: {
    id: string
    name: string | null
    phone: string
    segment: string
    totalSpent: number
    orderCount: number
    facebook: string | null
    note: string | null
  }
}

export function CareClient({ tasks }: { tasks: Task[] }) {
  const router = useRouter()
  const [openId, setOpenId] = useState<string | null>(null)
  const [note, setNote] = useState("")
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  // ===== HẾT VIỆC — phần thưởng tinh thần, khiến nhân viên quay lại mai =====
  if (tasks.length === 0) {
    return (
      <Card className="border-green-300 bg-green-50/60 p-12 text-center">
        <PartyPopper className="mx-auto mb-3 h-10 w-10 text-green-600" />
        <p className="text-lg font-bold text-green-800">
          Xong hết việc hôm nay! 🎉
        </p>
        <p className="mt-1 text-sm text-green-700">
          Không còn ai cần gọi. Hệ thống sẽ đẩy việc mới vào sáng mai.
        </p>
      </Card>
    )
  }

  function handleDone(
    taskId: string,
    channel: "CALL" | "ZALO",
    outcome: string
  ) {
    startTransition(async () => {
      const r = await completeCareTask({
        taskId,
        channel,
        outcome: outcome as any,
        content: note.trim() || "(không ghi chú)",
      })
      if (r.error) {
        alert("Lỗi: " + r.error)
        return
      }
      setOpenId(null)
      setNote("")
      router.refresh()
    })
  }

  function handleSkip(taskId: string) {
    if (!confirm("Bỏ qua việc này? Nó sẽ không hiện lại nữa.")) return
    startTransition(async () => {
      await skipCareTask(taskId)
      router.refresh()
    })
  }

  function copyScript(id: string, text: string) {
    navigator.clipboard.writeText(text)
    setCopiedId(id)
    setTimeout(() => setCopiedId(null), 1800)
  }

  return (
    <div className="space-y-3">
      {tasks.map((t) => {
        const type = t.type as CareType
        const meta = CARE_META[type] ?? CARE_META.ACCESSORY
        const seg =
          SEGMENT_META[t.customer.segment as keyof typeof SEGMENT_META] ??
          SEGMENT_META.NEW
        const name = t.customer.name || "anh/chị"
        const script = meta.script(name)
        const channel = SUGGESTED_CHANNEL[type] ?? "CALL"
        const isOpen = openId === t.id

        return (
          <Card
            key={t.id}
            className={`overflow-hidden border-l-4 ${meta.border} ${
              isOpen ? "ring-2 ring-primary/30" : ""
            }`}
          >
            <div className={`${meta.bg} p-4`}>
              {/* ── Dòng 1: khách + phân khúc ── */}
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base">{meta.icon}</span>
                    <Link
                      href={`/customers/${t.customer.id}`}
                      className="font-bold hover:underline"
                    >
                      {t.customer.name || "(chưa có tên)"}
                    </Link>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${seg.bg} ${seg.color}`}
                    >
                      {seg.icon} {seg.label}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${meta.color}`}
                    >
                      {meta.label}
                    </span>
                    {t.daysWaiting > 3 && (
                      <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                        chờ {t.daysWaiting} ngày
                      </span>
                    )}
                  </div>

                  {/* ── Dòng 2: SĐT bấm gọi được ── */}
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-sm">
                    <a
                      href={`tel:${t.customer.phone}`}
                      className="flex items-center gap-1 font-mono font-semibold text-primary hover:underline"
                    >
                      <Phone className="h-3.5 w-3.5" />
                      {t.customer.phone}
                    </a>
                    {t.customer.orderCount > 0 && (
                      <span className="text-xs text-muted-foreground">
                        {t.customer.orderCount} đơn ·{" "}
                        {formatVND(t.customer.totalSpent)}
                      </span>
                    )}
                  </div>

                  {/* ── Dòng 3: ngữ cảnh ── */}
                  <p className={`mt-1.5 text-xs font-medium ${meta.color}`}>
                    {t.context}
                  </p>

                  {t.customer.note && (
                    <p className="mt-1 text-xs italic text-muted-foreground">
                      📝 {t.customer.note}
                    </p>
                  )}
                </div>

                {/* ── Nút hành động ── */}
                <div className="flex shrink-0 gap-1.5">
                  <Button
                    size="sm"
                    onClick={() => {
                      setOpenId(isOpen ? null : t.id)
                      setNote("")
                    }}
                    className="gap-1"
                  >
                    {channel === "ZALO" ? (
                      <MessageCircle className="h-3.5 w-3.5" />
                    ) : (
                      <Phone className="h-3.5 w-3.5" />
                    )}
                    Đã liên hệ
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleSkip(t.id)}
                    title="Bỏ qua việc này"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {/* ── KỊCH BẢN GỌI ── */}
              <div className="mt-3 rounded-md border bg-background/80 p-3">
                <div className="mb-1 flex items-center justify-between">
                  <p className="text-[10px] font-bold uppercase text-muted-foreground">
                    💬 Nói gì {channel === "ZALO" && "(nhắn Zalo)"}
                  </p>
                  <button
                    type="button"
                    onClick={() => copyScript(t.id, script)}
                    className="flex items-center gap-1 text-[10px] font-semibold text-primary hover:underline"
                  >
                    {copiedId === t.id ? (
                      <>
                        <Check className="h-3 w-3" /> Đã chép
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" /> Chép
                      </>
                    )}
                  </button>
                </div>
                <p className="text-sm leading-relaxed">{script}</p>

                <div className="mt-2 space-y-0.5 border-t pt-2">
                  <p className="text-[11px] text-green-800">
                    <b>→ Bán được:</b> {meta.sell}
                  </p>
                  <p className="text-[11px] text-red-700">
                    <b>⚠️ Tránh:</b> {meta.avoid}
                  </p>
                </div>
              </div>

              {/* ── GHI NHẬN KẾT QUẢ — 1 CHẠM ── */}
              {isOpen && (
                <div className="mt-3 rounded-md border-2 border-primary/40 bg-background p-3">
                  <p className="mb-2 text-xs font-bold uppercase text-primary">
                    Kết quả cuộc liên hệ?
                  </p>

                  <Input
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Khách nói gì? (không bắt buộc)"
                    className="mb-2 h-9 text-sm"
                  />

                  <div className="flex flex-wrap gap-1.5">
                    {OUTCOME_META.map((o) => (
                      <button
                        key={o.v}
                        type="button"
                        disabled={pending}
                        onClick={() => handleDone(t.id, channel, o.v)}
                        className={`rounded-md px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${o.color}`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>

                  <p className="mt-2 text-[10px] text-muted-foreground">
                    📵 <b>Không nghe máy</b> → việc KHÔNG đóng, tự hẹn gọi lại
                    sau 2 ngày.
                  </p>
                </div>
              )}
            </div>
          </Card>
        )
      })}

      <p className="pt-2 text-center text-xs text-muted-foreground">
        Việc xếp theo mức sinh lời: 🔄 Đổi máy → 👑 VIP → 🛡️ Bảo hành → 🎂 Sinh
        nhật → 🎧 Phụ kiện
      </p>
    </div>
  )
}