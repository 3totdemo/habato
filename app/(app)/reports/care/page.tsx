// ============================================================================
// FILE MỚI — đặt tại: app/(app)/reports/care/page.tsx
// ----------------------------------------------------------------------------
// Đây là TRANG BÁO CÁO CSKH còn thiếu. Backend (getCareReport / getCareStats)
// đã có sẵn trong actions/care.ts từ lâu — chỉ chưa có trang nào gọi ra.
// Trang này kéo "khách nói gì" (Interaction.content) lên màn hình tổng hợp.
// Server Component, không cần "use client".
// ============================================================================

import type { ReactNode } from "react"
import Link from "next/link"
import { getCareReport, getCareStats } from "@/actions/care"
import { DateRangeFilter } from "@/components/shared/date-range-filter"

export const dynamic = "force-dynamic" // luôn lấy số liệu mới

const TYPE_LABEL: Record<string, string> = {
  DEBT_OVERDUE: "Đòi nợ quá hạn",
  DEBT_DUE_SOON: "Nhắc nợ sắp tới hạn",
  WARRANTY_END: "Sắp hết bảo hành",
  UPGRADE: "Đến chu kỳ đổi máy",
  BIRTHDAY: "Sinh nhật",
  VIP_SILENT: "VIP im lặng",
  FOLLOW_UP_3D: "Hỏi thăm sau 3 ngày",
  FOLLOW_UP_3M: "Hỏi thăm sau 3 tháng",
  FOLLOW_UP_9M: "Hỏi thăm sau 9 tháng",
  ACCESSORY: "Chào phụ kiện",
  MANUAL: "Liên hệ tự phát",
}

const OUTCOME_LABEL: Record<string, string> = {
  NO_ANSWER: "Không nghe máy",
  INTERESTED: "Quan tâm",
  NOT_NOW: "Chưa có nhu cầu",
  REFUSED: "Từ chối",
  CONVERTED: "Chốt / Thu được",
}

const OUTCOME_STYLE: Record<string, string> = {
  CONVERTED: "bg-emerald-100 text-emerald-700",
  INTERESTED: "bg-amber-100 text-amber-700",
  NOT_NOW: "bg-stone-100 text-stone-600",
  REFUSED: "bg-red-100 text-red-700",
  NO_ANSWER: "bg-stone-100 text-stone-400",
}

const label = (k: string) => TYPE_LABEL[k] ?? k
const vnDate = (d: Date | string) => new Date(d).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })

function Card({
  label,
  value,
  sub,
  accent,
}: {
  label: string
  value: ReactNode
  sub?: string
  accent?: boolean
}) {
  return (
    <div
      className={`rounded-xl border p-4 ${
        accent ? "border-amber-200 bg-amber-50" : "border-stone-200 bg-white"
      }`}
    >
      <div className="text-xs font-medium text-stone-500">{label}</div>
      <div className="mt-1 text-2xl font-bold text-stone-800">{value}</div>
      {sub ? <div className="mt-0.5 text-xs text-stone-500">{sub}</div> : null}
    </div>
  )
}

export default async function CareReportPage({
  searchParams,
}: {
  searchParams?: { from?: string; to?: string }
}) {
  // 🆕 Nhận khoảng thời gian từ URL (?from=&to=) — bộ lọc dùng chung
  const [report, stats] = await Promise.all([
    getCareReport({ from: searchParams?.from, to: searchParams?.to }),
    getCareStats(30),
  ])

  // getCareReport chỉ cho OWNER/ADMIN/MANAGER → null = không đủ quyền
  if (!report) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <h1 className="text-xl font-bold text-stone-800">Báo cáo chăm sóc khách</h1>
        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-stone-600">
          Bạn không có quyền xem báo cáo này. Chỉ <b>Chủ shop / Quản trị / Quản lý</b> mới
          xem được, vì báo cáo hiển thị nội dung khách phàn nàn về toàn shop.
        </p>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      {/* Tiêu đề */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-stone-800">Báo cáo chăm sóc khách (CSKH)</h1>
          <p className="text-sm text-stone-500">
            {report.rangeLabel} · nguồn: nhật ký từng cuộc gọi
          </p>
        </div>
        <Link
          href="/care"
          className="shrink-0 rounded-lg bg-stone-800 px-3 py-2 text-sm text-white hover:bg-stone-700"
        >
          Về màn chăm sóc
        </Link>
      </div>

      {/* 🆕 BỘ LỌC THỜI GIAN */}
      <DateRangeFilter defaultLabel="30 ngày qua" />

      {/* Tổng quan */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card label="Tổng cuộc liên hệ" value={report.total.toLocaleString("vi-VN")} />
        <Card label="Tỉ lệ bắt máy" value={`${report.answerRate}%`} />
        <Card
          label="Chốt / thu được"
          value={report.converted}
          sub={`${report.conversionRate}% tỉ lệ chốt`}
          accent
        />
        <Card
          label="Việc còn tồn hôm nay"
          value={(stats?.openCount ?? 0).toLocaleString("vi-VN")}
        />
      </div>

      {/* Hiệu quả đòi nợ */}
      {stats && stats.debtCalls > 0 ? (
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <div className="text-sm font-semibold text-stone-700">Hiệu quả đòi nợ</div>
          <p className="mt-1 text-sm text-stone-600">
            Gọi <b>{stats.debtCalls}</b> cuộc đòi/nhắc nợ · thu được{" "}
            <b className="text-emerald-700">{stats.debtCollected}</b> khoản ({stats.debtRate}%).
          </p>
        </div>
      ) : null}

      {/* Theo loại việc */}
      <section className="rounded-xl border border-stone-200 bg-white">
        <div className="border-b border-stone-100 px-4 py-3 text-sm font-semibold text-stone-700">
          Loại việc nào hiệu quả nhất
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-stone-500">
              <tr className="border-b border-stone-100">
                <th className="px-4 py-2 font-medium">Loại việc</th>
                <th className="px-4 py-2 text-right font-medium">Cuộc gọi</th>
                <th className="px-4 py-2 text-right font-medium">Bắt máy</th>
                <th className="px-4 py-2 text-right font-medium">Chốt</th>
                <th className="px-4 py-2 text-right font-medium">Tỉ lệ chốt</th>
              </tr>
            </thead>
            <tbody>
              {report.typeRows.map((r) => (
                <tr key={r.type} className="border-b border-stone-50">
                  <td className="px-4 py-2 text-stone-700">{label(r.type)}</td>
                  <td className="px-4 py-2 text-right text-stone-600">{r.calls}</td>
                  <td className="px-4 py-2 text-right text-stone-600">{r.answerRate}%</td>
                  <td className="px-4 py-2 text-right text-stone-600">{r.converted}</td>
                  <td className="px-4 py-2 text-right font-semibold text-stone-800">{r.rate}%</td>
                </tr>
              ))}
              {report.typeRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-stone-400">
                    Chưa có cuộc gọi nào trong khoảng {report.rangeLabel}.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      {/* Nhân viên */}
      {stats && stats.staff.length > 0 ? (
        <section className="rounded-xl border border-stone-200 bg-white">
          <div className="border-b border-stone-100 px-4 py-3 text-sm font-semibold text-stone-700">
            Nhân viên
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-stone-500">
                <tr className="border-b border-stone-100">
                  <th className="px-4 py-2 font-medium">Tên</th>
                  <th className="px-4 py-2 text-right font-medium">Cuộc gọi</th>
                  <th className="px-4 py-2 text-right font-medium">Quan tâm</th>
                  <th className="px-4 py-2 text-right font-medium">Chốt</th>
                  <th className="px-4 py-2 text-right font-medium">Tỉ lệ</th>
                </tr>
              </thead>
              <tbody>
                {stats.staff.map((s) => (
                  <tr key={s.staffId} className="border-b border-stone-50">
                    <td className="px-4 py-2 text-stone-700">{s.name}</td>
                    <td className="px-4 py-2 text-right text-stone-600">{s.calls}</td>
                    <td className="px-4 py-2 text-right text-stone-600">{s.interested}</td>
                    <td className="px-4 py-2 text-right text-stone-600">{s.converted}</td>
                    <td className="px-4 py-2 text-right font-semibold text-stone-800">{s.rate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* 🔴 Khách đang nói gì — chỗ "khách nói gì" của Sếp hiện ra ở đây */}
      <section className="rounded-xl border border-red-200 bg-white">
        <div className="border-b border-red-100 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          Khách đang phàn nàn / vướng mắc gì ({report.problems.length})
        </div>
        <ul className="divide-y divide-stone-50">
          {report.problems.map((p) => (
            <li key={p.id} className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
                <span
                  className={`rounded px-1.5 py-0.5 font-medium ${OUTCOME_STYLE[p.outcome] ?? ""}`}
                >
                  {OUTCOME_LABEL[p.outcome] ?? p.outcome}
                </span>
                <Link href={`/customers/${p.customerId}`} className="font-medium text-stone-700 hover:underline">
                  {p.customerName}
                </Link>
                <span>{p.phone}</span>
                <span>· {label(p.purpose)}</span>
                <span>· {p.staffName}</span>
                <span>· {vnDate(p.createdAt)}</span>
              </div>
              <p className="mt-1 text-sm text-stone-700">“{p.content}”</p>
            </li>
          ))}
          {report.problems.length === 0 ? (
            <li className="px-4 py-6 text-center text-sm text-stone-400">
              Chưa có phản hồi tiêu cực nào được ghi lại.
            </li>
          ) : null}
        </ul>
      </section>

      {/* 🟢 Chốt được nhờ nói gì */}
      {report.wins.length > 0 ? (
        <section className="rounded-xl border border-emerald-200 bg-white">
          <div className="border-b border-emerald-100 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
            Chốt được — nhân viên đã nói gì ({report.wins.length})
          </div>
          <ul className="divide-y divide-stone-50">
            {report.wins.map((w) => (
              <li key={w.id} className="px-4 py-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
                  <span className="font-medium text-stone-700">{w.customerName}</span>
                  <span>{w.phone}</span>
                  <span>· {label(w.purpose)}</span>
                  <span>· {w.staffName}</span>
                </div>
                <p className="mt-1 text-sm text-stone-700">“{w.content}”</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}