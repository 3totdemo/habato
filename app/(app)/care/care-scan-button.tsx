// app/(app)/care/care-scan-button.tsx
"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { runCareScan } from "@/actions/care"
import { Button } from "@/components/ui/button"
import { RefreshCw } from "lucide-react"

export function CareScanButton() {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState("")

  function scan() {
    setMsg("")
    start(async () => {
      const r: any = await runCareScan()
      if (r.error) {
        setMsg("❌ " + r.error)
        return
      }
      setMsg(
        r.created > 0
          ? `✅ Sinh ${r.created} việc mới`
          : "✓ Không có việc mới — đã quét xong"
      )
      router.refresh()
    })
  }

  return (
    <div className="flex items-center gap-2">
      {msg && (
        <span className="text-xs font-medium text-muted-foreground">{msg}</span>
      )}
      <Button
        variant="outline"
        size="sm"
        onClick={scan}
        disabled={pending}
        title="Cron tự chạy 7h sáng. Bấm đây nếu muốn thấy việc mới ngay."
      >
        <RefreshCw
          className={`mr-1 h-3.5 w-3.5 ${pending ? "animate-spin" : ""}`}
        />
        {pending ? "Đang quét…" : "Quét việc mới"}
      </Button>
    </div>
  )
}