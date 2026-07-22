"use client"
// app/(app)/warranty/exchange/exchange-client.tsx  (FILE MỚI)
import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { SearchableSelect } from "@/components/shared/searchable-select"
import { CustomerSearchDropdown } from "@/components/shared/customer-search-dropdown"
import { QuickAddCustomerModal } from "@/components/shared/quick-add-customer-modal"
import {
  getCustomerAccessoryPurchases,
  createAccessoryExchange,
} from "@/actions/warranty-exchange"
import { formatVND, formatNumber, parseVND } from "@/lib/utils"
import { ArrowLeft, User, X, UserPlus, RefreshCw, ShieldCheck } from "lucide-react"

type StockPart = { id: string; name: string; sku: string; qty: number }
type Purchase = {
  id: string
  productId: string
  productName: string
  sku: string
  qty: number
  orderCode: string
  orderDate: string | Date
  inWarranty: boolean
  warrantyEnd: string | Date | null
}

export default function ExchangeClient({
  branchId,
  branchName,
  stockParts,
}: {
  branchId: string
  branchName: string
  stockParts: StockPart[]
}) {
  const router = useRouter()
  const [customer, setCustomer] = useState<any>(null)
  const [custQuery, setCustQuery] = useState("")
  const [showQuickAdd, setShowQuickAdd] = useState(false)
  const [purchases, setPurchases] = useState<Purchase[]>([])
  const [loadingP, setLoadingP] = useState(false)

  const [originalOrderCode, setOriginalOrderCode] = useState("")
  const [replacementId, setReplacementId] = useState("")
  const [name, setName] = useState("")
  const [cost, setCost] = useState("")
  const [note, setNote] = useState("")
  const [error, setError] = useState("")
  const [pending, start] = useTransition()

  async function pickCustomer(c: any) {
    setCustomer(c)
    setCustQuery("")
    setLoadingP(true)
    try {
      const list = await getCustomerAccessoryPurchases(c.id)
      setPurchases((list as any) || [])
    } finally {
      setLoadingP(false)
    }
  }

  function chooseDefective(p: Purchase) {
    setName(p.productName)
    setOriginalOrderCode(p.orderCode)
    const match = stockParts.find((s) => s.id === p.productId)
    if (match) setReplacementId(match.id)
  }

  function submit() {
    setError("")
    if (!customer) return setError("Chọn khách hàng")
    if (!replacementId) return setError("Chọn phụ kiện thay thế từ kho")
    start(async () => {
      const r: any = await createAccessoryExchange({
        customerId: customer.id,
        branchId,
        replacementProductId: replacementId,
        name:
          name.trim() ||
          stockParts.find((s) => s.id === replacementId)?.name ||
          "",
        costPrice: parseVND(cost),
        originalOrderCode: originalOrderCode || undefined,
        note: note.trim() || undefined,
      })
      if (r.error) return setError(r.error)
      router.push(`/warranty/${r.warrantyId}`)
    })
  }

  const fmtDate = (d: any) =>
    d ? new Date(d).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : "—"

  return (
    <div className="p-6 max-w-2xl mx-auto">
      <div className="mb-6 flex items-center gap-3">
        <Button asChild variant="ghost" size="icon">
          <Link href="/warranty">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div>
          <h1 className="text-2xl font-bold">Đổi bảo hành phụ kiện</h1>
          <p className="text-sm text-muted-foreground">
            Xuất phụ kiện mới từ kho · miễn phí · {branchName}
          </p>
        </div>
      </div>

      {/* 1. Khách */}
      <Card className="p-5 mb-4">
        <div className="mb-3 flex items-center gap-2">
          <div className="grid h-6 w-6 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
            1
          </div>
          <h2 className="font-semibold">Khách hàng</h2>
        </div>

        {customer ? (
          <div className="flex items-center justify-between rounded-md border bg-secondary/30 p-3">
            <div className="flex items-center gap-2">
              <User className="h-4 w-4 text-muted-foreground" />
              <div>
                <p className="font-medium">{customer.name || "(chưa có tên)"}</p>
                <p className="text-xs text-muted-foreground">{customer.phone}</p>
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setCustomer(null)
                setPurchases([])
              }}
            >
              <X className="mr-1 h-3 w-3" /> Đổi khách
            </Button>
          </div>
        ) : (
          <div className="relative">
            <div className="flex gap-2">
              <Input
                value={custQuery}
                onChange={(e) => setCustQuery(e.target.value)}
                placeholder="Gõ SĐT để tìm khách..."
                className="flex-1"
                inputMode="numeric"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowQuickAdd(true)}
              >
                <UserPlus className="mr-1 h-4 w-4" /> Khách mới
              </Button>
            </div>
            {custQuery.trim().length >= 3 && (
              <CustomerSearchDropdown
                query={custQuery}
                onSelect={(c: any) => pickCustomer(c)}
                onClose={() => setCustQuery("")}
              />
            )}
          </div>
        )}
      </Card>

      {/* 2. Phụ kiện khách đã mua (tra hạn BH) */}
      {customer && (
        <Card className="p-5 mb-4">
          <div className="mb-3 flex items-center gap-2">
            <div className="grid h-6 w-6 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
              2
            </div>
            <h2 className="font-semibold">Phụ kiện khách đã mua</h2>
          </div>

          {loadingP ? (
            <p className="text-sm text-muted-foreground">Đang tra...</p>
          ) : purchases.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Không thấy phụ kiện nào khách này từng mua. Vẫn có thể đổi thủ công ở
              bước 3.
            </p>
          ) : (
            <div className="divide-y rounded-md border">
              {purchases.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between px-3 py-2 text-sm"
                >
                  <div>
                    <p className="font-medium">{p.productName}</p>
                    <p className="text-xs text-muted-foreground">
                      Đơn {p.orderCode} · {fmtDate(p.orderDate)}
                      {p.inWarranty ? (
                        <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-[10px] font-bold text-green-700">
                          <ShieldCheck className="h-3 w-3" /> Còn BH đến{" "}
                          {fmtDate(p.warrantyEnd)}
                        </span>
                      ) : (
                        <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-bold text-gray-500">
                          Hết hạn BH
                        </span>
                      )}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant={p.inWarranty ? "default" : "outline"}
                    onClick={() => chooseDefective(p)}
                  >
                    Đổi cái này
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* 3. Xuất cái mới từ kho */}
      {customer && (
        <Card className="p-5 mb-4">
          <div className="mb-3 flex items-center gap-2">
            <div className="grid h-6 w-6 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
              3
            </div>
            <h2 className="font-semibold">Xuất phụ kiện mới (từ kho)</h2>
          </div>

          <div className="space-y-3">
            <div>
              <label className="text-xs font-semibold uppercase text-muted-foreground">
                Chọn phụ kiện thay từ kho <span className="text-destructive">*</span>
              </label>
              <div className="mt-1">
                <SearchableSelect
                  value={replacementId}
                  onChange={(v) => {
                    setReplacementId(v)
                    const s = stockParts.find((x) => x.id === v)
                    if (s && !name) setName(s.name)
                  }}
                  placeholder="Chọn phụ kiện còn trong kho..."
                  options={stockParts.map((s) => ({
                    value: s.id,
                    label: s.name,
                    sub: `${s.sku} · còn ${s.qty}`,
                  }))}
                />
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  Tên ghi trên phiếu
                </label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="VD: Sạc iP 20W"
                  className="mt-1"
                />
              </div>
              <div>
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  Giá vốn cái mới (chi phí BH)
                </label>
                <Input
                  value={cost ? formatNumber(parseVND(cost)) : ""}
                  onChange={(e) => setCost(e.target.value)}
                  placeholder="0"
                  inputMode="numeric"
                  className="mt-1"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold uppercase text-muted-foreground">
                Ghi chú
              </label>
              <Input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="VD: sạc không vào điện · khách còn giữ hộp..."
                className="mt-1"
              />
            </div>
          </div>
        </Card>
      )}

      {error && (
        <p className="mb-3 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      {customer && (
        <Button
          type="button"
          size="lg"
          className="w-full"
          disabled={pending}
          onClick={submit}
        >
          <RefreshCw className="mr-2 h-4 w-4" />
          {pending ? "Đang tạo phiếu đổi..." : "Xác nhận đổi & tạo phiếu"}
        </Button>
      )}

      {showQuickAdd && (
        <QuickAddCustomerModal
          defaultPhone={custQuery}
          onCreated={(c) => {
            pickCustomer(c)
            setShowQuickAdd(false)
          }}
          onClose={() => setShowQuickAdd(false)}
        />
      )}
    </div>
  )
}