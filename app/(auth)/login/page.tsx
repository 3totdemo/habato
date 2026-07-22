"use client"
import { useState } from "react"
import { SHOP } from "@/lib/shop-config"
import { signIn } from "next-auth/react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card } from "@/components/ui/card"

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    setLoading(true)
    const result = await signIn("credentials", {
      email,
      password,
      redirect: false,
    })
    setLoading(false)
    if (result?.error) {
      setError("Sai email hoặc mật khẩu")
    } else {
      const res = await fetch("/api/auth/session")
const session = await res.json()
if (session?.user?.role === "OWNER") {
router.push("/dashboard")
} else {
router.push("/pos")
}
router.refresh()

      router.refresh()
    }
  }

  return (
    <div className="min-h-screen grid place-items-center bg-gradient-to-b from-primary/5 to-background">
      <Card className="w-full max-w-md p-8">
        <div className="mb-6 text-center">
          <h1 className="text-2xl font-bold">{SHOP.name.toUpperCase()}</h1>
          <p className="text-sm text-muted-foreground">Đăng nhập vào hệ thống</p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-sm font-medium">Email</label>
            <Input type="email" value={email} onChange={e => setEmail(e.target.value)} required />
          </div>
          <div>
            <label className="text-sm font-medium">Mật khẩu</label>
            <Input type="password" value={password} onChange={e => setPassword(e.target.value)} required />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button type="submit" size="lg" className="w-full" disabled={loading}>
            {loading ? "Đang đăng nhập..." : "Đăng nhập"}
          </Button>
        </form>
        <p className="mt-4 text-xs text-center text-muted-foreground">
          Chúc bạn một ngày làm việc hiệu quả và nhiều niềm vui cùng {SHOP.name}.    
        </p>
      </Card>
    </div>
  )
}