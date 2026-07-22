import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Shield,
  ShieldCheck,
  ShieldX,
  Phone,
  Smartphone,
  CalendarCheck,
  CalendarX,
  AlertTriangle,
  ArrowLeft,
} from "lucide-react";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { Logo } from "@/components/shared/logo";
import { isValidIMEI } from "@/lib/utils";
import { SHOP } from "@/lib/shop-config"

/**
 * KẾT QUẢ TRA CỨU BẢO HÀNH — PUBLIC, không cần đăng nhập
 * Đường dẫn: /tra-cuu-imei/ket-qua?imei=354569110123458
 *
 * Truy vấn THẲNG DB (không gọi qua API) — nhanh hơn, render sẵn ở server.
 * Logic khớp 100% với /api/imei/[imei] (dành cho app/web bên ngoài gọi).
 *
 * Khách chỉ thấy 4 thứ:
 *   1. Tên sản phẩm (kèm bản dung lượng)
 *   2. Ngày bắt đầu bảo hành (= ngày xuất hoá đơn)
 *   3. Ngày kết thúc bảo hành
 *   4. Hotline
 *
 * ❌ TUYỆT ĐỐI KHÔNG hiện: tên/SĐT khách, giá bán, giá vốn, tình trạng máy, chi nhánh.
 */

const HOTLINE_DISPLAY = SHOP.hotline;
const HOTLINE_TEL = SHOP.hotlineTel;

export const metadata: Metadata = {
  title: `Kết quả tra cứu bảo hành | ${SHOP.name}`,
  description: `Kết quả kiểm tra bảo hành máy theo số IMEI tại ${SHOP.name}.`,
  robots: { index: false }, // trang kết quả — không cần Google lập chỉ mục
};

/** 15/03/2026 */
function fmtDate(d: Date | null) {
  if (!d) return "—";
  return d.toLocaleDateString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh", // giờ Việt Nam — máy chủ chạy UTC
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

type Lookup =
  | { ok: false; message: string }
  | {
      ok: true;
      productName: string;
      warrantyStart: Date;
      warrantyEnd: Date | null;
      warrantyMonths: number;
      daysLeft: number;
      underWarranty: boolean;
    };

async function lookup(rawImei: string): Promise<Lookup> {
  const raw = rawImei.trim();
  const digits = raw.replace(/\D/g, "");
  const serial = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  // IMEI = 15 số hợp lệ; Serial = chữ+số >= 6
  const isImei = digits.length === 15 && isValidIMEI(digits);
  const imei = isImei ? digits : serial.length >= 6 ? serial : "";

  if (!imei) {
    return {
      ok: false,
      message:
        "Mã không hợp lệ. Nhập IMEI 15 số (bấm *#06#) hoặc số Serial trên máy/hộp.",
    };
  }

  const unit = await db.productUnit.findUnique({
    where: { imei },
    include: {
      product: { select: { name: true } },
      orderItems: {
        select: {
          warrantyMonths: true,
          warrantyEnd: true,
          order: { select: { createdAt: true } },
        },
        orderBy: { order: { createdAt: "desc" } },
        take: 1,
      },
    },
  });

  const lastItem = unit?.orderItems[0];

  if (!unit || !lastItem) {
    return {
      ok: false,
      message:
        `Không tìm thấy máy này. Có thể IMEI nhập chưa đúng, hoặc máy không được mua tại ${SHOP.name}.`,
    };
  }

  // Bảo hành tính từ NGÀY XUẤT HOÁ ĐƠN
  const warrantyStart = lastItem.order.createdAt;
  const months = lastItem.warrantyMonths ?? 0;

  // Ưu tiên cột warrantyEnd chốt lúc bán; đơn cũ chưa có → tự tính
  let warrantyEnd: Date | null = lastItem.warrantyEnd ?? null;
  if (!warrantyEnd && months > 0) {
    const d = new Date(warrantyStart);
    d.setMonth(d.getMonth() + months);
    warrantyEnd = d;
  }

  const daysLeft = warrantyEnd
    ? Math.max(
        0,
        Math.ceil((warrantyEnd.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
      )
    : 0;

  return {
    ok: true,
    productName: unit.product.name,
    warrantyStart,
    warrantyEnd,
    warrantyMonths: months,
    daysLeft,
    underWarranty: daysLeft > 0,
  };
}

export default async function IMEIResultPage({
  searchParams,
}: {
  searchParams: { imei?: string };
}) {
  const imei = searchParams?.imei ?? "";
  const result = imei ? await lookup(imei) : null;

  return (
    <div className="min-h-screen bg-gradient-to-b from-primary/5 to-background">
      {/* Header — giống hệt trang tra cứu */}
      <header className="border-b bg-card">
        <div className="container flex h-16 items-center justify-between">
          <a href="/tra-cuu-imei" className="flex items-center gap-2">
            <Logo withText size={36} />
          </a>

          <a
            href={`tel:${HOTLINE_TEL}`}
            className="flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1.5 text-sm font-semibold text-primary transition hover:bg-primary/10"
            aria-label={`Gọi hotline ${HOTLINE_DISPLAY}`}
          >
            <Phone className="h-4 w-4" />
            <span className="hidden sm:inline">{HOTLINE_DISPLAY}</span>
            <span className="sm:hidden">Hotline</span>
          </a>
        </div>
      </header>

      <main className="container py-10 md:py-16">
        <div className="mx-auto max-w-xl">
          <a
            href="/tra-cuu-imei"
            className="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition hover:text-primary"
          >
            <ArrowLeft className="h-4 w-4" />
            Tra cứu máy khác
          </a>

          {/* IMEI đã tra */}
          {imei && (
            <p className="mb-3 text-center text-sm text-muted-foreground">
              IMEI:{" "}
              <span className="font-mono font-semibold tracking-wider text-foreground">
                {imei.replace(/\D/g, "")}
              </span>
            </p>
          )}

          {/* ===== KHÔNG NHẬP GÌ ===== */}
          {!result && (
            <Card>
              <CardContent className="p-8 text-center">
                <Shield className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  Chưa có IMEI để tra cứu.
                </p>
                <Button asChild className="mt-4">
                  <a href="/tra-cuu-imei">Nhập IMEI</a>
                </Button>
              </CardContent>
            </Card>
          )}

          {/* ===== TÌM THẤY ===== */}
          {result?.ok && (
            <Card className="overflow-hidden">
              {/* Dải trạng thái bảo hành */}
              <div
                className={`flex items-center gap-3 px-6 py-5 text-white ${
                  result.underWarranty ? "bg-emerald-600" : "bg-muted-foreground"
                }`}
              >
                {result.underWarranty ? (
                  <ShieldCheck className="h-7 w-7 shrink-0" />
                ) : (
                  <ShieldX className="h-7 w-7 shrink-0" />
                )}
                <div>
                  <p className="text-lg font-bold leading-tight">
                    {result.underWarranty
                      ? `Còn bảo hành ${result.daysLeft} ngày`
                      : "Đã hết hạn bảo hành"}
                  </p>
                  <p className="mt-0.5 text-xs opacity-90">
                    Máy được mua tại {SHOP.name}
                  </p>
                </div>
              </div>

              <CardContent className="p-0">
                {/* Tên sản phẩm */}
                <div className="border-b px-6 py-5">
                  <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    <Smartphone className="h-4 w-4" />
                    Sản phẩm
                  </p>
                  <p className="mt-1 text-xl font-bold leading-snug">
                    {result.productName}
                  </p>
                </div>

                {/* Mốc bảo hành */}
                <div className="grid grid-cols-2 divide-x border-b">
                  <div className="px-6 py-5">
                    <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      <CalendarCheck className="h-4 w-4" />
                      Bắt đầu
                    </p>
                    <p className="mt-1 text-lg font-bold">
                      {fmtDate(result.warrantyStart)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Ngày xuất hoá đơn
                    </p>
                  </div>

                  <div className="px-6 py-5">
                    <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      <CalendarX className="h-4 w-4" />
                      Kết thúc
                    </p>
                    <p
                      className={`mt-1 text-lg font-bold ${
                        result.underWarranty
                          ? "text-emerald-700"
                          : "text-muted-foreground"
                      }`}
                    >
                      {fmtDate(result.warrantyEnd)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {result.warrantyMonths > 0
                        ? `Bảo hành ${result.warrantyMonths} tháng`
                        : "Không bảo hành"}
                    </p>
                  </div>
                </div>

                {/* Hotline */}
                <a
                  href={`tel:${HOTLINE_TEL}`}
                  className="flex items-center justify-between gap-3 bg-secondary px-6 py-4 transition hover:bg-secondary/70"
                >
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Cần hỗ trợ bảo hành?
                    </p>
                    <p className="mt-0.5 text-xl font-bold tracking-wide">
                      {HOTLINE_DISPLAY}
                    </p>
                  </div>
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary">
                    <Phone className="h-5 w-5 text-primary-foreground" />
                  </span>
                </a>
              </CardContent>
            </Card>
          )}

          {/* ===== KHÔNG TÌM THẤY ===== */}
          {result && !result.ok && (
            <Card className="overflow-hidden border-amber-200">
              <CardContent className="p-0">
                <div className="flex gap-3 bg-amber-50 p-6">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                  <div>
                    <p className="font-semibold text-amber-900">
                      Không tìm thấy máy này
                    </p>
                    <p className="mt-1 text-sm leading-relaxed text-amber-800">
                      {result.message}
                    </p>
                  </div>
                </div>

                <a
                  href={`tel:${HOTLINE_TEL}`}
                  className="flex items-center justify-between gap-3 bg-secondary px-6 py-4 transition hover:bg-secondary/70"
                >
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Chắc chắn đã mua tại {SHOP.name}?
                    </p>
                    <p className="mt-0.5 text-xl font-bold tracking-wide">
                      {HOTLINE_DISPLAY}
                    </p>
                  </div>
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary">
                    <Phone className="h-5 w-5 text-primary-foreground" />
                  </span>
                </a>

                <div className="border-t p-4 text-center">
                  <Button asChild variant="outline">
                    <a href="/tra-cuu-imei">Thử IMEI khác</a>
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </main>

      <footer className="border-t bg-card">
        <div className="container flex flex-col items-center gap-2 py-6 text-center text-xs text-muted-foreground">
          <a
            href={`tel:${HOTLINE_TEL}`}
            className="inline-flex items-center gap-1.5 font-semibold text-foreground hover:text-primary"
          >
            <Phone className="h-3.5 w-3.5" />
            Hotline {HOTLINE_DISPLAY}
          </a>
          <p>
            © {new Date().getFullYear()} {SHOP.name}. {SHOP.slogan}
            thành tốt nhất · Hậu mãi tốt nhất.
          </p>
        </div>
      </footer>
    </div>
  );
}