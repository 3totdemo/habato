"use client"

import { useTransition } from "react"
import { Button } from "@/components/ui/button"
import { toggleUserActive } from "@/actions/user"
import { Lock, Unlock } from "lucide-react"

export function UserToggleButton({
  userId,
  userName,
  active,
}: {
  userId: string
  userName: string
  active: boolean
}) {
  const [pending, startTransition] = useTransition()

  function handleToggle() {
    const msg = active
      ? `Khóa tài khoản "${userName}"? Người này sẽ không đăng nhập được nữa.`
      : `Mở khóa tài khoản "${userName}"?`
    if (!confirm(msg)) return

    startTransition(async () => {
      const result = await toggleUserActive(userId)
      if (result.error) {
        alert("Lỗi: " + result.error)
      }
    })
  }

  return (
    <Button
      variant={active ? "outline" : "default"}
      size="sm"
      onClick={handleToggle}
      disabled={pending}
    >
      {active ? (
        <>
          <Lock className="mr-1 h-3 w-3" /> Khóa
        </>
      ) : (
        <>
          <Unlock className="mr-1 h-3 w-3" /> Mở
        </>
      )}
    </Button>
  )
}