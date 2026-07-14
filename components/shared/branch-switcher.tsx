"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { switchBranch } from "@/actions/branch"
import { Store, Check, ChevronsUpDown } from "lucide-react"

type Branch = { id: string; name: string; address?: string | null }

export function BranchSwitcher({
  branches,
  currentBranch,
}: {
  branches: Branch[]
  currentBranch: Branch | null
}) {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const router = useRouter()

  function handleSwitch(branchId: string) {
    if (branchId === currentBranch?.id) {
      setOpen(false)
      return
    }
    startTransition(async () => {
      const result = await switchBranch(branchId)
      if (result.error) {
        alert(result.error)
      } else {
        setOpen(false)
        router.refresh()
      }
    })
  }

  if (!currentBranch) {
    return (
      <p className="text-xs text-destructive">
        Chưa được gán chi nhánh nào
      </p>
    )
  }

  // Chỉ có 1 CN → không cần nút đổi
  if (branches.length <= 1) {
    return (
      <div>
        <p className="flex items-center gap-1 font-semibold text-foreground">
          <Store className="h-3 w-3" /> {currentBranch.name}
        </p>
        {currentBranch.address && (
          <p className="text-[11px]">{currentBranch.address}</p>
        )}
      </div>
    )
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        disabled={pending}
        className="flex w-full items-center justify-between gap-2 rounded-md border bg-background px-2 py-1.5 text-left transition hover:border-primary"
      >
        <div className="flex-1 min-w-0">
          <p className="flex items-center gap-1 text-xs font-semibold text-foreground truncate">
            <Store className="h-3 w-3 shrink-0" /> {currentBranch.name}
          </p>
          {currentBranch.address && (
            <p className="text-[10px] text-muted-foreground truncate">
              {currentBranch.address}
            </p>
          )}
        </div>
        <ChevronsUpDown className="h-3 w-3 shrink-0 text-muted-foreground" />
      </button>

      {open && (
        <>
          {/* Lớp phủ để đóng khi click ra ngoài */}
          <div
            className="fixed inset-0 z-40"
            onClick={() => setOpen(false)}
          />
          <div className="absolute bottom-full left-0 right-0 z-50 mb-1 overflow-hidden rounded-md border bg-popover shadow-lg">
            <p className="border-b bg-secondary/50 px-2 py-1.5 text-[10px] font-semibold uppercase text-muted-foreground">
              Chọn chi nhánh làm việc
            </p>
            {branches.map((b) => {
              const active = b.id === currentBranch.id
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => handleSwitch(b.id)}
                  disabled={pending}
                  className={`flex w-full items-center gap-2 border-b px-2 py-2 text-left text-xs transition last:border-0 hover:bg-secondary/50 ${
                    active ? "bg-primary/5 font-semibold" : ""
                  }`}
                >
                  <Store
                    className={`h-3 w-3 shrink-0 ${
                      active ? "text-primary" : "text-muted-foreground"
                    }`}
                  />
                  <div className="flex-1 min-w-0">
                    <p className="truncate text-foreground">{b.name}</p>
                    {b.address && (
                      <p className="truncate text-[10px] text-muted-foreground">
                        {b.address}
                      </p>
                    )}
                  </div>
                  {active && (
                    <Check className="h-3 w-3 shrink-0 text-primary" />
                  )}
                </button>
              )
            })}
          </div>
        </>
      )}

      {pending && (
        <p className="mt-1 text-[10px] text-primary">Đang chuyển...</p>
      )}
    </div>
  )
}