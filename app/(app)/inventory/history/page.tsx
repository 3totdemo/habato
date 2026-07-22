import Link from "next/link"
import { getTransferHistory } from "@/actions/inventory"
import { DateRangeFilter } from "@/components/shared/date-range-filter"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react"

export const dynamic = "force-dynamic"

export default async function TransferHistoryPage({
  searchParams,
}: {
  searchParams: { from?: string; to?: string; page?: string }
}) {
  const page = parseInt(searchParams?.page || "1") || 1
  const { rows, total, pageSize } = await getTransferHistory({
    from: searchParams?.from,
    to: searchParams?.to,
    page,
  })
  const totalPages = Math.max(1, Math.ceil(total / pageSize))

  const fmt = (d: Date) => new Date(d).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })
  const qs = (p: number) => {
    const sp = new URLSearchParams()
    if (searchParams?.from) sp.set("from", searchParams.from)
    if (searchParams?.to) sp.set("to", searchParams.to)
    sp.set("page", String(p))
    return `?${sp.toString()}`
  }

  return (
    <div className="p-4 md:p-6">
      <div className="mb-6 flex items-center gap-3">
        <Button asChild variant="ghost" size="icon">
          <Link href="/inventory">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div>
          <h1 className="text-2xl font-bold">Lịch sử chuyển kho</h1>
          <p className="text-sm text-muted-foreground">
            Ai chuyển gì, khi nào — {total} lượt
          </p>
        </div>
      </div>

      <div className="mb-4">
        <DateRangeFilter />
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary/50 text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Thời gian</th>
                <th className="px-4 py-3">Người chuyển</th>
                <th className="px-4 py-3">Nội dung</th>
                <th className="px-4 py-3">Kho nhận</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-8 text-center text-muted-foreground"
                  >
                    Chưa có lượt chuyển kho nào trong khoảng này.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id} className="border-t align-top">
                    <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                      {fmt(r.createdAt)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className="font-medium">{r.staff}</span>
                    </td>
                    <td className="px-4 py-3">{r.detail}</td>
                    <td className="whitespace-nowrap px-4 py-3">{r.toBranch}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-3">
          {page > 1 ? (
            <Button asChild variant="outline" size="sm">
              <Link href={qs(page - 1)}>
                <ChevronLeft className="mr-1 h-4 w-4" /> Trước
              </Link>
            </Button>
          ) : (
            <span />
          )}
          <span className="text-sm text-muted-foreground">
            Trang {page}/{totalPages}
          </span>
          {page < totalPages ? (
            <Button asChild variant="outline" size="sm">
              <Link href={qs(page + 1)}>
                Sau <ChevronRight className="ml-1 h-4 w-4" />
              </Link>
            </Button>
          ) : (
            <span />
          )}
        </div>
      )}
    </div>
  )
}