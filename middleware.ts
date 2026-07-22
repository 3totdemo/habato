import { auth } from "@/auth"
import { NextResponse } from "next/server"
import { SHOP } from "@/lib/shop-config"

/**
 * Middleware phân quyền route cho 7 vai trò:
 * OWNER, ADMIN, MANAGER, SALES, CSKH, ACCOUNTING, WAREHOUSE
 *
 * ⚠️⚠️ QUY TẮC SỐNG CÒN — ĐỌC TRƯỚC KHI SỬA:
 *   Luật khớp theo TIỀN TỐ (startsWith). Nếu tên thư mục route KHÔNG khớp
 *   chính xác prefix khai ở đây → KHÔNG có luật nào áp dụng → TRANG MỞ TOANG
 *   cho mọi người đã đăng nhập.
 *
 *   Đã từng dính 2 lần:
 *     - Khai "/suppliers" nhưng thư mục là "/supplier"  → công nợ NCC lộ hết
 *     - Khai "/reports/debts" nhưng route thật là "/debts" → nợ khách lộ hết
 *
 *   👉 MỖI KHI THÊM TRANG MỚI: thêm luật vào đây NGAY. Không có luật = không khoá.
 */

/* ==========================================================================
 * PUBLIC ROUTES
 * ========================================================================== */
const PUBLIC_ROUTES = [
  "/login",
  "/tra-cuu-imei", // trang tra cứu + trang kết quả
  "/api/imei", // API tra cứu — cho app/web ngoài gọi
]

/** Đường dẫn công khai CẦN chặn quét hàng loạt */
const RATE_LIMITED = ["/tra-cuu-imei", "/api/imei"]

/* ==========================================================================
 * RATE LIMIT — cửa sổ trượt, lưu trong bộ nhớ
 * ==========================================================================
 * ⚠️ Bộ nhớ nằm trên TỪNG instance Edge của Vercel, bị xoá khi instance ngủ.
 *    Chặn được người quét thường, KHÔNG chặn nổi kẻ đổi IP liên tục.
 *    Đủ cho một shop bán lẻ. Cần chắc hơn → Upstash Redis.
 */
const LIMIT_PER_MIN = 10
const LIMIT_PER_HOUR = 60

type Hit = { minute: number[]; hour: number[] }
const hits = new Map<string, Hit>()

function sweep(now: number) {
  if (hits.size < 5000) return
  // ⚠️ Không dùng "for...of hits" — tsconfig target es5 không cho duyệt Map trực tiếp.
  //    Map.forEach là phương thức runtime, chạy được ở mọi target.
  const stale: string[] = []
  hits.forEach((h, ip) => {
    if (h.hour.every((t) => now - t > 3_600_000)) stale.push(ip)
  })
  stale.forEach((ip) => hits.delete(ip))
}

function isRateLimited(ip: string): { blocked: boolean; retryAfter: number } {
  const now = Date.now()
  sweep(now)

  const h = hits.get(ip) ?? { minute: [], hour: [] }
  h.minute = h.minute.filter((t) => now - t < 60_000)
  h.hour = h.hour.filter((t) => now - t < 3_600_000)

  if (h.minute.length >= LIMIT_PER_MIN) {
    hits.set(ip, h)
    return {
      blocked: true,
      retryAfter: Math.ceil((60_000 - (now - h.minute[0])) / 1000),
    }
  }
  if (h.hour.length >= LIMIT_PER_HOUR) {
    hits.set(ip, h)
    return {
      blocked: true,
      retryAfter: Math.ceil((3_600_000 - (now - h.hour[0])) / 1000),
    }
  }

  h.minute.push(now)
  h.hour.push(now)
  hits.set(ip, h)
  return { blocked: false, retryAfter: 0 }
}

function getClientIp(req: any): string {
  const xff = req.headers.get("x-forwarded-for")
  if (xff) return xff.split(",")[0].trim()
  return req.headers.get("x-real-ip") || req.ip || "unknown"
}

/* ==========================================================================
 * BẢN ĐỒ QUYỀN — route cụ thể hơn đặt TRƯỚC route chung
 * ========================================================================== */
const ROUTE_PERMISSIONS: { prefix: string; roles: string[] }[] = [
  // ── TIỀN BẠC — chặt nhất ────────────────────────────────────────────────
  // Báo cáo lợi nhuận — ADMIN KHÔNG được (theo yêu cầu chủ shop)
  { prefix: "/reports/profit", roles: ["OWNER", "ACCOUNTING"] },

  // 🆕 CÔNG NỢ KHÁCH HÀNG — route thật là /debts (KHÔNG phải /reports/debts).
  //    Trước đây khai sai prefix → trang này MỞ TOANG cho mọi vai. Đã vá.
  //    ⚙️ Anh chỉnh danh sách vai ở dòng dưới cho khớp cách shop vận hành.
  { prefix: "/debts", roles: ["OWNER", "ADMIN", "MANAGER", "ACCOUNTING", "CSKH"] },

  // Báo cáo doanh thu chung
  { prefix: "/reports", roles: ["OWNER", "ADMIN", "MANAGER", "ACCOUNTING"] },

  // 🆕 CÔNG NỢ NCC — thư mục đã đổi tên supplier → suppliers cho khớp.
  //    Giữ luôn luật cho "/supplier" (số ít) phòng còn link cũ sót đâu đó.
  { prefix: "/suppliers", roles: ["OWNER", "ADMIN", "ACCOUNTING"] },
  { prefix: "/supplier", roles: ["OWNER", "ADMIN", "ACCOUNTING"] },

  // ── VẬN HÀNH ────────────────────────────────────────────────────────────
  { prefix: "/purchases", roles: ["OWNER", "ADMIN", "MANAGER", "WAREHOUSE"] },
  { prefix: "/audit-log", roles: ["OWNER", "ADMIN", "MANAGER", "ACCOUNTING"] },
  { prefix: "/dashboard", roles: ["OWNER"] },
  { prefix: "/settings", roles: ["OWNER", "ADMIN"] },
  { prefix: "/inventory", roles: ["OWNER", "ADMIN", "MANAGER", "WAREHOUSE"] },
  { prefix: "/pos", roles: ["OWNER", "ADMIN", "MANAGER", "SALES"] },
  { prefix: "/orders", roles: ["OWNER", "ADMIN", "MANAGER", "SALES", "ACCOUNTING", "CSKH"] },
  { prefix: "/returns", roles: ["OWNER", "ADMIN", "MANAGER", "SALES"] },

  // 🆕 CHĂM SÓC KHÁCH HÀNG — trước đây KHÔNG có luật nào.
  //    Khớp đúng danh sách vai đang hiện trong sidebar.
  { prefix: "/care", roles: ["OWNER", "ADMIN", "MANAGER", "CSKH", "SALES"] },

  { prefix: "/products", roles: ["OWNER", "ADMIN", "MANAGER", "SALES", "CSKH", "ACCOUNTING", "WAREHOUSE"] },
  // 🔒 TỆP KHÁCH LÀ TÀI SẢN GIÁ TRỊ NHẤT CỦA SHOP.
  //    Nhân viên nghỉ việc mà xem được cả danh sách 23.000 khách + tổng chi tiêu
  //    = mang cả tệp khách sang shop đối thủ.
  //
  //    SALES: KHÔNG cần. Ở POS họ tìm khách qua ô SĐT (dropdown) — vẫn chạy.
  //    CSKH:  chỉ được mở HỒ SƠ TỪNG NGƯỜI (phải biết ID), KHÔNG xem danh sách.
  //           Ở /care họ tìm khách bằng SĐT — vẫn đủ để làm việc.
  //
  //    ⚠️ THỨ TỰ QUAN TRỌNG: .find() lấy luật ĐẦU TIÊN khớp tiền tố.
  //       "/customers/" (chi tiết) phải đứng TRƯỚC "/customers" (danh sách).
  // 🆕 20/07: MỞ cho CSKH + SALES để họ CHĂM SÓC được khách.
  //    Bù lại, TIỀN bị giấu ở tầng dữ liệu (getCustomerStats + bảng danh sách):
  //    họ thấy TÊN · SĐT · SỐ ĐƠN · phân khúc, KHÔNG thấy tổng chi tiêu
  //    và KHÔNG thấy tổng doanh thu. Nút Xuất Excel vẫn CHỈ OWNER.
  // 🆕 Đơn đặt trước — SALES và CSKH là người nhận cọc từ khách nhắn tin
  { prefix: "/reservations", roles: ["OWNER", "ADMIN", "MANAGER", "SALES", "CSKH"] },
  // 🆕 Thu hộ trả góp — Kế toán cũng vào để đối soát và xác nhận đã nộp
  { prefix: "/thu-ho", roles: ["OWNER", "ADMIN", "MANAGER", "SALES", "CSKH", "ACCOUNTING"] },
  // 🆕 Thu máy cũ — Kho vào để kiểm tra máy trước khi mở bán
  { prefix: "/thu-cu", roles: ["OWNER", "ADMIN", "MANAGER", "SALES", "WAREHOUSE", "ACCOUNTING"] },
  // 🆕 Kiểm kho — Kho là người đi quét chính
  { prefix: "/kiem-kho", roles: ["OWNER", "ADMIN", "MANAGER", "WAREHOUSE", "ACCOUNTING"] },
  { prefix: "/customers/", roles: ["OWNER", "ADMIN", "MANAGER", "CSKH", "SALES"] },
  { prefix: "/customers", roles: ["OWNER", "ADMIN", "MANAGER", "CSKH", "SALES"] },
  { prefix: "/warranty", roles: ["OWNER", "ADMIN", "MANAGER", "SALES", "CSKH", "WAREHOUSE"] },
]

/** Trang mặc định khi 1 vai đăng nhập (nơi đẩy về khi bị chặn) */
function getHomeForRole(role?: string): string {
  switch (role) {
    case "OWNER":
    case "ADMIN":
      return "/products"
    case "MANAGER":
      return "/pos"
    case "ACCOUNTING":
      return "/reports/sales"
    case "WAREHOUSE":
      return "/inventory"
    case "CSKH":
      return "/care"
    case "SALES":
    default:
      return "/pos"
  }
}

/* ==========================================================================
 * MIDDLEWARE
 * ========================================================================== */
export default auth((req) => {
  const path = req.nextUrl.pathname
  const user = req.auth?.user
  const role = (user as any)?.role as string | undefined

  /* ---------- 1. RATE LIMIT (chạy TRƯỚC mọi thứ) ---------- */
  if (RATE_LIMITED.some((p) => path.startsWith(p))) {
    const ip = getClientIp(req)
    const { blocked, retryAfter } = isRateLimited(ip)

    if (blocked) {
      if (path.startsWith("/api/")) {
        return NextResponse.json(
          {
            verified: false,
            error: "Bạn tra cứu quá nhanh. Vui lòng thử lại sau ít phút.",
            hotline: SHOP.hotline,
          },
          { status: 429, headers: { "Retry-After": String(retryAfter) } }
        )
      }

      return new NextResponse(
        `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Tra cứu quá nhanh · ${SHOP.name}</title></head>
<body style="font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#f8fafc;padding:24px">
<div style="max-width:420px;text-align:center">
<div style="font-size:44px">⏳</div>
<h1 style="font-size:20px;margin:12px 0 8px;color:#0f172a">Bạn tra cứu hơi nhanh</h1>
<p style="color:#64748b;font-size:14px;line-height:1.6;margin:0 0 20px">
Vui lòng đợi khoảng ${retryAfter} giây rồi thử lại.<br>
Cần hỗ trợ gấp, gọi hotline bên dưới.</p>
<a href="tel:${SHOP.hotlineTel}" style="display:inline-block;background:#da251d;color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:600">
📞 ${SHOP.hotline}</a>
<p style="margin-top:22px"><a href="/tra-cuu-imei" style="color:#64748b;font-size:13px">← Quay lại tra cứu</a></p>
</div></body></html>`,
        {
          status: 429,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Retry-After": String(retryAfter),
          },
        }
      )
    }
  }

  /* ---------- 2. Trang công khai ---------- */
  if (PUBLIC_ROUTES.some((p) => path.startsWith(p))) {
    if (user && path === "/login") {
      return NextResponse.redirect(new URL(getHomeForRole(role), req.url))
    }
    return NextResponse.next()
  }

  /* ---------- 3. Chưa đăng nhập → /login ---------- */
  if (!user) {
    return NextResponse.redirect(new URL("/login", req.url))
  }

  /* ---------- 4. Root "/" → trang mặc định theo vai ---------- */
  if (path === "/") {
    return NextResponse.redirect(new URL(getHomeForRole(role), req.url))
  }

  /* ---------- 5. Kiểm tra quyền theo bản đồ ---------- */
  const rule = ROUTE_PERMISSIONS.find((r) => path.startsWith(r.prefix))
  if (rule && role && !rule.roles.includes(role)) {
    return NextResponse.redirect(new URL(getHomeForRole(role), req.url))
  }

  return NextResponse.next()
})

/**
 * ⚠️ matcher mặc định LOẠI TRỪ toàn bộ /api → API tra cứu KHÔNG đi qua middleware.
 *    Thêm riêng "/api/imei/:path*" để nó được rate-limit,
 *    nhưng KHÔNG đụng /api/auth (NextAuth) — đụng vào là vòng lặp đăng nhập.
 */
export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico).*)",
    "/api/imei/:path*",
  ],
}