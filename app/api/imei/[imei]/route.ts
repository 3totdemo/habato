import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isValidIMEI } from "@/lib/utils";

/**
 * API PUBLIC tra cứu BẢO HÀNH theo IMEI
 * GET /api/imei/[imei]
 *
 * 🔄 CẬP NHẬT 12/07/2026 — RÚT GỌN, chỉ trả thông tin bảo hành.
 *    ❌ KHÔNG còn trả `condition` / `quality` (A/B/C).
 *       Lý do: condition là chữ NỘI BỘ nhân viên gõ khi nhập máy — không
 *       kiểm soát được nội dung, để lộ ra ngoài là rủi ro thương hiệu.
 *
 * BẢO MẬT — tuyệt đối KHÔNG trả:
 *    - Tên / SĐT / địa chỉ khách hàng
 *    - Giá bán, giá vốn
 *    - Chi nhánh, nhân viên bán
 *
 * Trả về:
 * {
 *   verified, productName, purchaseDate, warrantyStart,
 *   warrantyEnd, warrantyMonths, daysLeft, underWarranty, hotline
 * }
 *
 * ⚠️ Quan hệ trong schema là orderItems (MẢNG), không phải orderItem
 */

const HOTLINE = "0828.17.17.17";

export async function GET(
  _req: NextRequest,
  { params }: { params: { imei: string } }
) {
  const imei = params.imei?.trim().replace(/\D/g, "");

  if (!isValidIMEI(imei)) {
    return NextResponse.json(
      {
        verified: false,
        error: "IMEI không hợp lệ (cần đúng 15 chữ số)",
        hotline: HOTLINE,
      },
      { status: 400 }
    );
  }

  const unit = await db.productUnit.findUnique({
    where: { imei },
    include: {
      product: { select: { name: true } },
      orderItems: {
        select: {
          warrantyMonths: true,
          warrantyEnd: true,
          order: { select: { createdAt: true, type: true } },
        },
        orderBy: { order: { createdAt: "desc" } },
        take: 1,
      },
    },
  });

  const lastItem = unit?.orderItems[0];

  // Chưa bán, hoặc IMEI không có trong hệ thống
  if (!unit || !lastItem) {
    return NextResponse.json({
      verified: false,
      message:
        "Không tìm thấy máy này. Có thể IMEI chưa đúng, hoặc máy chưa được bán tại 3 Tốt Mobile.",
      hotline: HOTLINE,
    });
  }

  // ===== Ngày bắt đầu BH = ngày xuất hoá đơn =====
  const warrantyStart = lastItem.order.createdAt;
  const months = lastItem.warrantyMonths ?? 0;

  // Ngày kết thúc: ưu tiên cột warrantyEnd đã chốt lúc bán.
  // Chưa có (đơn cũ) → tự tính từ ngày mua + số tháng.
  let warrantyEnd: Date | null = lastItem.warrantyEnd ?? null;
  if (!warrantyEnd && months > 0) {
    const d = new Date(warrantyStart);
    d.setMonth(d.getMonth() + months);
    warrantyEnd = d;
  }

  // Số ngày còn lại (làm tròn lên, không âm)
  const daysLeft = warrantyEnd
    ? Math.max(
        0,
        Math.ceil(
          (warrantyEnd.getTime() - Date.now()) / (1000 * 60 * 60 * 24)
        )
      )
    : 0;

  return NextResponse.json({
    verified: true,
    productName: unit.product.name, // gồm cả bản dung lượng, VD "iPhone 13 Pro Max 128GB"
    purchaseDate: warrantyStart.toISOString(), // ngày mua = ngày xuất hoá đơn
    warrantyStart: warrantyStart.toISOString(), // BH tính từ ngày này
    warrantyEnd: warrantyEnd ? warrantyEnd.toISOString() : null,
    warrantyMonths: months,
    daysLeft,
    underWarranty: daysLeft > 0,
    hotline: HOTLINE,
  });
}