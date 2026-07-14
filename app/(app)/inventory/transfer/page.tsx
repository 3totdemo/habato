"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { findByIMEIs, transferUnits } from "@/actions/inventory"
import {
  ArrowLeft,
  ArrowLeftRight,
  Search,
  CheckCircle2,
  XCircle,
  AlertTriangle,
} from "lucide-react"
import { formatIMEI } from "@/lib/utils"

type Transferable = {
  id: string
  imei: string
  productName: string
  sku: string
}

type SearchResult = {
  transferable: Transferable[]
  notFound: string[]
  wrongBranch: { imei: string; currentBranch: string }[]
  notInStock: { imei: string; status: string }[]
}

export default function TransferPage() {
  const [fromBranchId, setFromBranchId] = useState("shop1")
  const [toBranchId, setToBranchId] = useState("shop2")
  const [imeisRaw, setImeisRaw] = useState("")
  const [note, setNote] = useState("")
  const [searchResult, setSearchResult] = useState<SearchResult | null>(null)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")
  const [searching, startSearching] = useTransition()
  const [transferring, startTransferring] = useTransition()

  const imeisList = imeisRaw
    .split(/[\n,;\s]+/)
    .map((i) => i.trim())
    .filter((i) => i.length > 0)

  // Bước 1: Tìm IMEI
  function handleSearch(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    setSuccess("")
    setSearchResult(null)

    if (fromBranchId === toBranchId) {
      setError("Chi nhánh nguồn và đích phải khác nhau")
      return
    }
    if (imeisList.length === 0) {
      setError("Chưa nhập IMEI nào")
      return
    }

    startSearching(async () => {
      const result = await findByIMEIs(imeisList, fromBranchId)
      if (result.error) {
        setError(result.error)
        return
      }
      setSearchResult({
        transferable: result.transferable || [],
        notFound: result.notFound || [],
        wrongBranch: result.wrongBranch || [],
        notInStock: result.notInStock || [],
      })
    })
  }

  // Bước 2: Chuyển kho
  function handleTransfer() {
    if (!searchResult || searchResult.transferable.length === 0) return
    setError("")
    setSuccess("")

    startTransferring(async () => {
      const result = await transferUnits({
        unitIds: searchResult.transferable.map((u) => u.id),
        fromBranchId,
        toBranchId,
        note: note || undefined,
      })
      if (result.error) {
        setError(result.error)
      } else {
        setSuccess(
          `✓ Đã chuyển ${searchResult.transferable.length} máy từ ${
            fromBranchId === "shop1" ? "Shop 1" : "Shop 2"
          } sang ${toBranchId === "shop1" ? "Shop 1" : "Shop 2"}`
        )
        setImeisRaw("")
        setNote("")
        setSearchResult(null)
      }
    })
  }

  const BRANCH_NAMES: Record<string, string> = {
    shop1: "Shop 1 · 41 Quang Trung",
    shop2: "Shop 2 · 145 Quang Trung",
  }

  const hasIssues =
    searchResult &&
    (searchResult.notFound.length > 0 ||
      searchResult.wrongBranch.length > 0 ||
      searchResult.notInStock.length > 0)

  return (
    <div className="p-6 max-w-3xl mx-auto">
      {/* Header */}
      <div className="mb-6 flex items-center gap-3">
        <Button asChild variant="ghost" size="icon">
          <Link href="/inventory">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div className="flex items-center gap-3 flex-1">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
            <ArrowLeftRight className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Chuyển kho</h1>
            <p className="text-sm text-muted-foreground">
              Chuyển máy giữa 2 chi nhánh · Ghi log StockMovement
            </p>
          </div>
        </div>
      </div>

      {/* Bước 1: Nhập thông tin */}
      <Card className="p-6 mb-4">
        <div className="mb-3 flex items-center gap-2">
          <div className="grid h-6 w-6 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
            1
          </div>
          <h2 className="font-semibold">Chọn chi nhánh và IMEI</h2>
        </div>

        <form onSubmit={handleSearch} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-medium">Từ chi nhánh</label>
              <select
                value={fromBranchId}
                onChange={(e) => setFromBranchId(e.target.value)}
                className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="shop1">Shop 1 · 41 Quang Trung</option>
                <option value="shop2">Shop 2 · 145 Quang Trung</option>
              </select>
            </div>
            <div>
              <label className="text-sm font-medium">Đến chi nhánh</label>
              <select
                value={toBranchId}
                onChange={(e) => setToBranchId(e.target.value)}
                className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="shop1">Shop 1 · 41 Quang Trung</option>
                <option value="shop2">Shop 2 · 145 Quang Trung</option>
              </select>
            </div>
          </div>

          <div>
            <label className="text-sm font-medium">
              Danh sách IMEI cần chuyển ({imeisList.length} IMEI)
            </label>
            <textarea
              value={imeisRaw}
              onChange={(e) => setImeisRaw(e.target.value)}
              rows={6}
              placeholder={"354569110123458\n354569110123466\n..."}
              className="w-full font-mono text-sm rounded-md border border-input bg-background p-3 focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          <div>
            <label className="text-sm font-medium">Ghi chú (không bắt buộc)</label>
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="VD: Chuyển bổ sung cho Shop 2 do khách đặt"
            />
          </div>

          <Button
            type="submit"
            variant="outline"
            disabled={searching || imeisList.length === 0}
            className="w-full"
          >
            <Search className="mr-2 h-4 w-4" />
            {searching ? "Đang tra..." : "Tra IMEI"}
          </Button>
        </form>
      </Card>

      {/* Lỗi */}
      {error && (
        <Card className="mb-4 border-destructive/30 bg-destructive/5 p-4">
          <p className="text-sm text-destructive font-medium">
            <XCircle className="inline h-4 w-4 mr-1 mb-0.5" />
            {error}
          </p>
        </Card>
      )}

      {/* Success */}
      {success && (
        <Card className="mb-4 border-green-300 bg-green-50 p-4">
          <p className="text-sm text-green-700 font-semibold">{success}</p>
          <p className="text-xs text-green-700/70 mt-1">
            Vào{" "}
            <Link href="/inventory" className="underline">
              /inventory
            </Link>{" "}
            để xem tồn kho mới.
          </p>
        </Card>
      )}

      {/* Bước 2: Xác nhận */}
      {searchResult && (
        <Card className="p-6">
          <div className="mb-4 flex items-center gap-2">
            <div className="grid h-6 w-6 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
              2
            </div>
            <h2 className="font-semibold">Xác nhận chuyển kho</h2>
          </div>

          {/* IMEI hợp lệ */}
          {searchResult.transferable.length > 0 && (
            <div className="mb-3">
              <p className="text-sm font-semibold text-green-700 mb-2 flex items-center gap-1">
                <CheckCircle2 className="h-4 w-4" />
                {searchResult.transferable.length} máy sẵn sàng chuyển
              </p>
              <div className="rounded-md border border-green-200 bg-green-50 p-3 max-h-48 overflow-y-auto">
                <ul className="space-y-1 text-xs">
                  {searchResult.transferable.map((u) => (
                    <li key={u.id} className="flex justify-between font-mono">
                      <span>{formatIMEI(u.imei)}</span>
                      <span className="text-muted-foreground">
                        {u.productName}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* Cảnh báo IMEI có vấn đề */}
          {hasIssues && (
            <div className="mb-3">
              <p className="text-sm font-semibold text-amber-700 mb-2 flex items-center gap-1">
                <AlertTriangle className="h-4 w-4" />
                {(searchResult.notFound.length +
                  searchResult.wrongBranch.length +
                  searchResult.notInStock.length)}{" "}
                IMEI có vấn đề (sẽ bỏ qua)
              </p>
              <div className="rounded-md border border-amber-200 bg-amber-50 p-3 max-h-40 overflow-y-auto space-y-2">
                {searchResult.notFound.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-amber-700 mb-1">
                      Không tìm thấy trong DB:
                    </p>
                    <ul className="text-xs font-mono space-y-0.5">
                      {searchResult.notFound.map((imei) => (
                        <li key={imei}>{imei}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {searchResult.wrongBranch.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-amber-700 mb-1">
                      Không ở chi nhánh nguồn:
                    </p>
                    <ul className="text-xs space-y-0.5">
                      {searchResult.wrongBranch.map((w) => (
                        <li key={w.imei}>
                          <span className="font-mono">{w.imei}</span> — đang ở{" "}
                          <b>{w.currentBranch}</b>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {searchResult.notInStock.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-amber-700 mb-1">
                      Không phải IN_STOCK:
                    </p>
                    <ul className="text-xs space-y-0.5">
                      {searchResult.notInStock.map((n) => (
                        <li key={n.imei}>
                          <span className="font-mono">{n.imei}</span> — status{" "}
                          <b>{n.status}</b>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Nút chuyển */}
          {searchResult.transferable.length > 0 ? (
            <Button
              onClick={handleTransfer}
              size="lg"
              disabled={transferring}
              className="w-full"
            >
              <ArrowLeftRight className="mr-2 h-4 w-4" />
              {transferring
                ? "Đang chuyển..."
                : `Chuyển ${searchResult.transferable.length} máy: ${BRANCH_NAMES[fromBranchId]} → ${BRANCH_NAMES[toBranchId]}`}
            </Button>
          ) : (
            <p className="text-sm text-center text-muted-foreground py-4">
              Không có máy nào hợp lệ để chuyển.
            </p>
          )}
        </Card>
      )}
    </div>
  )
}