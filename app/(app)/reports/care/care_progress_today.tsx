// ============================================================================
// FILE MỚI — đặt tại: app/(app)/care/care-progress-today.tsx
// ----------------------------------------------------------------------------
// Thanh "Việc hôm nay / Xong việc hôm nay" cho từng nhân viên.
// Server Component → tự làm mới sau mỗi lần bấm "đã liên hệ"
// (nhờ revalidatePath("/care") đã có sẵn trong completeCareTask).
//
// CÁCH DÙNG: mở app/(app)/care/page.tsx, thêm 2 dòng:
//   import CareProgressToday from "./care-progress-today"
//   ...rồi đặt <CareProgressToday /> ở ĐẦU phần nội dung trang.
//
// ⚠️ Nếu trang /care của Sếp là "use client" (Client Component) thì không
//    import trực tiếp Server Component vào được — báo em, em đưa bản client.
// ============================================================================

import { getMyCareProgress } from "@/actions/care"

export default async function CareProgressToday() {
  const p = await getMyCareProgress()
  if (!p) return null

  return (
    <div className="mb-4 rounded-xl border border-stone-200 bg-white p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="text-sm font-semibold text-stone-700">
          {p.allDone ? "Xong việc hôm nay ✅" : "Việc hôm nay của bạn"}
        </div>
        <div className="text-sm text-stone-500">
          Đã xong <b className="text-stone-800">{p.doneToday}</b>
          {p.total > 0 ? <> / {p.total}</> : null} · còn{" "}
          <b className="text-stone-800">{p.remaining}</b>
        </div>
      </div>

      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-stone-100">
        <div
          className={`h-full rounded-full transition-all ${
            p.allDone ? "bg-emerald-500" : "bg-amber-500"
          }`}
          style={{ width: `${p.percent}%` }}
        />
      </div>

      <div className="mt-2 text-xs text-stone-500">
        Hôm nay bạn đã liên hệ <b>{p.calls}</b> cuộc · chốt/thu được{" "}
        <b className="text-emerald-700">{p.converted}</b>
        {p.debtCollected > 0 ? (
          <>
            {" "}
            · thu nợ <b>{p.debtCollected}</b>
          </>
        ) : null}
        .
      </div>
    </div>
  )
}