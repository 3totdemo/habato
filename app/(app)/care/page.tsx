import { auth } from "@/auth" // 🆕 để biết vai trò, ẩn/hiện nút quét
import { getCareTasks, getCareStats } from "@/actions/care"
import { Card } from "@/components/ui/card"
import { CareClient } from "./care-client"
import { CareScanButton } from "./care-scan-button" // 🆕
import {
  PhoneCall,
  CheckCircle2,
  TrendingUp,
  Target,
  Wallet,
} from "lucide-react"

export const dynamic = "force-dynamic"

/**
 * TRANG CSKH — màn hình nhân viên mở lên MỖI SÁNG
 *
 * Triết lý thiết kế: đây KHÔNG phải bảng thống kê.
 * Nó trả lời đúng một câu: "Bây giờ tôi gọi cho ai, và nói gì?"
 *
 * Gọi hết → màn hình trống + "Xong việc hôm nay ✅"
 * Cảm giác hoàn thành là thứ khiến nhân viên quay lại ngày mai.
 */
export default async function CarePage() {
  const session = await auth() // 🆕
  const role = (session?.user as any)?.role as string | undefined // 🆕
  const canScan = ["OWNER", "ADMIN", "MANAGER"].includes(role ?? "") // 🆕

  const [tasks, stats] = await Promise.all([getCareTasks(), getCareStats(30)])

  return (
    <div className="p-6">
      {/* ===== HEADER ===== */}
      <div className="mb-5 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
          <PhoneCall className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">Chăm sóc khách hàng</h1>
          <p className="text-sm text-muted-foreground">
            Việc hôm nay · Hệ thống tự đẩy ra, bạn chỉ việc gọi
          </p>
        </div>

        {/* 🆕 Quét việc bằng tay — cron chạy 7h sáng, nút này để không phải đợi */}
        {canScan && (
          <div className="ml-auto">
            <CareScanButton />
          </div>
        )}
      </div>

      {/* ===== CHỈ SỐ ===== */}
      {stats && (
        <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
          <Card
            className={
              tasks.length > 0 ? "border-primary/40 bg-primary/5 p-4" : "p-4"
            }
          >
            <p className="flex items-center gap-1 text-xs uppercase text-muted-foreground">
              <Target className="h-3 w-3" /> Việc cần gọi
            </p>
            <p className="mt-1 text-3xl font-bold tabular text-primary">
              {tasks.length}
            </p>
          </Card>

          <Card className="p-4">
            <p className="flex items-center gap-1 text-xs uppercase text-muted-foreground">
              <PhoneCall className="h-3 w-3" /> Đã gọi (30 ngày)
            </p>
            <p className="mt-1 text-3xl font-bold tabular">
              {stats.totalCalls}
            </p>
          </Card>

          <Card className="border-green-300 bg-green-50/60 p-4">
            <p className="flex items-center gap-1 text-xs uppercase text-green-800">
              <CheckCircle2 className="h-3 w-3" /> Chốt đơn
            </p>
            <p className="mt-1 text-3xl font-bold tabular text-green-800">
              {stats.converted}
            </p>
          </Card>

          <Card className="p-4">
            <p className="flex items-center gap-1 text-xs uppercase text-muted-foreground">
              <TrendingUp className="h-3 w-3" /> Tỷ lệ chốt
            </p>
            <p
              className={`mt-1 text-3xl font-bold tabular ${
                stats.conversionRate >= 10
                  ? "text-green-700"
                  : stats.totalCalls > 10
                  ? "text-amber-700"
                  : ""
              }`}
            >
              {stats.conversionRate}%
            </p>
            <p className="mt-0.5 text-[10px] text-muted-foreground">
              Lành mạnh: 10–20%
            </p>
          </Card>

          {/* 🆕 HIỆU QUẢ ĐÒI NỢ — với việc đòi nợ, "chốt" = THU ĐƯỢC TIỀN */}
          <Card
            className={
              stats.debtCalls > 0 && stats.debtRate < 50
                ? "border-red-300 bg-red-50/60 p-4"
                : "p-4"
            }
          >
            <p className="flex items-center gap-1 text-xs uppercase text-muted-foreground">
              <Wallet className="h-3 w-3" /> Đòi nợ thu được
            </p>
            <p
              className={`mt-1 text-3xl font-bold tabular ${
                stats.debtCalls > 0 && stats.debtRate < 50 ? "text-red-700" : ""
              }`}
            >
              {stats.debtRate}%
            </p>
            <p className="mt-0.5 text-[10px] text-muted-foreground">
              {stats.debtCollected}/{stats.debtCalls} cuộc gọi thu được tiền
            </p>
          </Card>
        </div>
      )}

      {/* ===== DANH SÁCH VIỆC ===== */}
      <CareClient tasks={tasks} />

      {/* ===== BẢNG XẾP HẠNG NHÂN VIÊN ===== */}
      {stats && stats.staff.length > 0 && (
        <Card className="mt-6 p-5">
          <h2 className="mb-3 text-sm font-semibold">
            Nhân viên CSKH · 30 ngày qua
          </h2>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                <th className="py-2">Nhân viên</th>
                <th className="py-2 text-right">Cuộc gọi</th>
                <th className="py-2 text-right">Quan tâm</th>
                <th className="py-2 text-right">Chốt đơn</th>
                <th className="py-2 text-right">Tỷ lệ</th>
              </tr>
            </thead>
            <tbody>
              {stats.staff.map((s, i) => (
                <tr key={s.staffId} className="border-t">
                  <td className="py-2.5 font-medium">
                    {i === 0 && stats.staff.length > 1 && "🏆 "}
                    {s.name}
                  </td>
                  <td className="py-2.5 text-right tabular">{s.calls}</td>
                  <td className="py-2.5 text-right tabular text-blue-700">
                    {s.interested}
                  </td>
                  <td className="py-2.5 text-right font-bold tabular text-green-700">
                    {s.converted}
                  </td>
                  <td className="py-2.5 text-right font-semibold tabular">
                    {s.rate}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  )
}