"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { findUnitForWarranty, createWarranty } from "@/actions/warranty"
import { formatIMEI } from "@/lib/utils"
import { ArrowLeft, ScanLine, User, Wrench, Check } from "lucide-react"

type UnitInfo = {
  id: string
  imei: string
  productName: string
  customer: { id: string; name: string; phone: string }
  soldDate: Date
  warrantyMonths: number
}

export default function NewWarrantyPage() {
  const router = useRouter()
  const [imei, setImei] = useState("")
  const [unit, setUnit] = useState<UnitInfo | null>(null)
  const [issue, setIssue] = useState("")
  const [error, setError] = useState("")
  const [pending, startTransition] = useTransition()

  async function handleFindImei(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    const result = await findUnitForWarranty(imei)
    if (result.error) {
      setError(result.error)
      setUnit(null)
      return
    }
    setUnit(result.unit as UnitInfo)
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!unit) return
    setError("")
    startTransition(async () => {
      const result = await createWarranty({
        unitId: unit.id,
        customerId: unit.customer.id,
        issue,
      })
      if (result.error) {
        setError(result.error)
        return
      }
      router.push(`/warranty/${result.warrantyId}`)
    })
  }

  // Tính số ngày còn bảo hành
  const daysLeft = unit
    ? Math.max(
        0,
        Math.floor(
          (new Date(unit.soldDate).getTime() +
            unit.warrantyMonths * 30 * 24 * 60 * 60 * 1000 -
            Date.now()) /
            (24 * 60 * 60 * 1000)
        )
      )
    : 0

  return (
    <div className="p-6 max-w-2xl mx-auto">
      {/* Header */}
      <div className="mb-6 flex items-center gap-3">
        <Button asChild variant="ghost" size="icon">
          <Link href="/warranty">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div>
          <h1 className="text-2xl font-bold">Tạo phiếu bảo hành</h1>
          <p className="text-sm text-muted-foreground">
            Tra IMEI để tự động điền thông tin khách
          </p>
        </div>
      </div>

      {/* Bước 1: Nhập IMEI */}
      <Card className="p-6 mb-4">
        <div className="mb-3 flex items-center gap-2">
          <div className="grid h-6 w-6 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
            1
          </div>
          <h2 className="font-semibold">Nhập IMEI máy khách mang đến</h2>
        </div>

        <form onSubmit={handleFindImei} className="flex gap-2">
          <div className="relative flex-1">
            <ScanLine className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
            <Input
              autoFocus
              value={imei}
              onChange={(e) => setImei(e.target.value)}
              placeholder="15 chữ số IMEI"
              className="h-12 pl-10 font-mono"
              inputMode="numeric"
            />
          </div>
          <Button type="submit" size="lg">
            Tra máy
          </Button>
        </form>

        {error && (
          <p className="mt-3 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
      </Card>

      {/* Bước 2: Thông tin máy + khách */}
      {unit && (
        <Card className="p-6 mb-4 border-primary/30 bg-primary/5">
          <div className="mb-3 flex items-center gap-2">
            <div className="grid h-6 w-6 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
              <Check className="h-3 w-3" />
            </div>
            <h2 className="font-semibold">Thông tin máy + khách</h2>
          </div>

          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-xs text-muted-foreground">Model</p>
              <p className="font-medium">{unit.productName}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">IMEI</p>
              <p className="font-mono">{formatIMEI(unit.imei)}</p>
            </div>
            <div className="flex items-center gap-2">
              <User className="h-4 w-4 text-muted-foreground" />
              <div>
                <p className="font-medium">{unit.customer.name}</p>
                <p className="text-xs text-muted-foreground">{unit.customer.phone}</p>
              </div>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Ngày mua</p>
              <p className="font-medium">
                {new Date(unit.soldDate).toLocaleDateString("vi-VN")}
              </p>
            </div>
            <div className="col-span-2 border-t pt-2">
              <p className="text-xs text-muted-foreground">Bảo hành</p>
              <p className="font-medium">
                {unit.warrantyMonths} tháng ·{" "}
                <span
                  className={
                    daysLeft > 30
                      ? "text-green-700"
                      : daysLeft > 0
                      ? "text-amber-700"
                      : "text-destructive"
                  }
                >
                  {daysLeft > 0
                    ? `Còn ${daysLeft} ngày`
                    : "HẾT BẢO HÀNH"}
                </span>
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* Bước 3: Mô tả lỗi */}
      {unit && (
        <Card className="p-6">
          <div className="mb-3 flex items-center gap-2">
            <div className="grid h-6 w-6 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
              3
            </div>
            <h2 className="font-semibold">Mô tả lỗi khách báo</h2>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <textarea
              value={issue}
              onChange={(e) => setIssue(e.target.value)}
              required
              rows={4}
              placeholder="VD: Máy không nhận sạc, camera mờ, loa rè, cảm ứng chậm..."
              className="w-full rounded-md border p-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />

            <Button
              type="submit"
              size="lg"
              disabled={pending}
              className="w-full"
            >
              <Wrench className="mr-2 h-4 w-4" />
              {pending ? "Đang tạo phiếu..." : "Tạo phiếu bảo hành"}
            </Button>
          </form>
        </Card>
      )}
    </div>
  )
}