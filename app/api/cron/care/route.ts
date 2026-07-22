import { NextResponse } from "next/server"
import { generateCareTasks } from "@/actions/care"
import { releaseHeldReferrals, expireOldPoints } from "@/actions/points"

/**
 * CRON — SINH VIỆC CSKH MỖI SÁNG
 * Đường dẫn: app/api/cron/care/route.ts
 *
 * Chạy tự động 7h sáng VN mỗi ngày (vercel.json · "0 0 * * *" = 00:00 UTC).
 * An toàn khi chạy nhiều lần: generateCareTasks() có skipDuplicates.
 */
export const dynamic = "force-dynamic"
export const maxDuration = 60

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET
  const auth = req.headers.get("authorization")

  /* 🔒 FAIL CLOSED — sửa lỗ hổng của bản cũ.
   *
   * Bản cũ: if (secret && auth !== ...) → nếu QUÊN set CRON_SECRET thì
   * secret = undefined → điều kiện false → BỎ QUA KIỂM TRA. Endpoint mở toang
   * mà không có cảnh báo nào. Lỗi bảo mật im lặng là loại nguy hiểm nhất.
   *
   * Bản này: thiếu secret trên production → CHẶN. Thà gãy còn hơn hở. */
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      return NextResponse.json(
        { ok: false, error: "CRON_SECRET chưa được cấu hình" },
        { status: 500 }
      )
    }
    // Ở máy local (dev) thì cho chạy tự do để anh test bằng trình duyệt
  } else if (auth !== `Bearer ${secret}`) {
    // Vercel Cron tự gửi header: Authorization: Bearer <CRON_SECRET>
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  try {
    const result = await generateCareTasks(secret)

    /* 🆕 TÍCH ĐIỂM — 2 việc định kỳ, gộp chung cron cho gọn:
     *   1. Mở khoá điểm giới thiệu đã qua 7 ngày giữ
     *   2. Cho hết hạn các lô điểm quá 12 tháng
     * Lỗi ở đây KHÔNG được làm hỏng việc sinh việc CSKH. */
    let points: any = {}
    try {
      points.released = await releaseHeldReferrals(secret)
      points.expired = await expireOldPoints(secret)
    } catch (e: any) {
      points.error = e?.message ?? String(e)
    }

    return NextResponse.json({
      ok: true,
      at: new Date().toISOString(),
      ...result,
      points,
    })
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e.message }, { status: 500 })
  }
}