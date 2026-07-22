import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isValidIMEI } from "@/lib/utils";
import { SHOP } from "@/lib/shop-config"

/**
 * API PUBLIC tra cứu BẢO HÀNH theo IMEI
 * GET /api/imei/[imei]
 *
 * 🔄 CẬP NHẬT 14/07/2026 — VÁ 2 LỖ HỔNG:
 *
 *    ① Chỉ tính bảo hành từ đơn BÁN (type = SALE).
 *       Trước đây lấy đơn MỚI NHẤT bất kể loại. Khách trả hàng sinh ra đơn
 *       RETURN có createdAt mới hơn → take:1 vớ đúng nó → máy nằm trên kệ
 *       shop vẫn báo "Còn bảo hành 364 ngày".
 *
 *    ② Máy phải ĐANG thuộc sở hữu khách mới có bảo hành.
 *       Shop mua lại máy cũ → unit về IN_STOCK, nhưng đơn SALE cũ vẫn còn
 *       trong DB → API vẫn báo còn bảo hành của CHỦ CŨ. Khách đứng ở quầy
 *       quét IMEI máy trên kệ, thấy "còn 300 ngày", rồi cãi khi shop cấp
 *       bảo hành mới ngắn hơn.
 *
 * 📌 CHỈ TRẢ ĐƠN BÁN GẦN NHẤT. Không trả lịch sử các chủ cũ.
 *    orderBy desc + take 1 = chủ hiện tại. Chủ cũ vô hình với public.
 *
 * BẢO MẬT — tuyệt đối KHÔNG trả:
 *    - Tên / SĐT / địa chỉ khách hàng
 *    - Giá bán, giá vốn
 *    - Chi nhánh, nhân viên bán
 *    - condition / quality (A/B/C) — chữ nội bộ, không kiểm soát nội dung
 *
 * ⚠️ Quan hệ trong schema là orderItems (MẢNG), không phải orderItem
 */

const HOTLINE = SHOP.hotline;

/**
 * Máy chỉ có bảo hành hiệu lực khi ĐANG nằm trong tay khách.
 *   SOLD     = đã bán, khách đang giữ
 *   WARRANTY = đang gửi bảo hành tại shop (vẫn là máy của khách)
 * Các trạng thái còn lại — IN_STOCK / RETURNED / DAMAGED — máy thuộc về shop:
 *   IN_STOCK = trên kệ (máy mới, HOẶC máy đã mua lại từ khách cũ)
 *   RETURNED = khách vừa trả về
 *   DAMAGED  = hỏng, không bán
 * → Cả ba đều KHÔNG có bảo hành, dù trong DB còn đơn bán cũ.
 */
const OWNED_BY_CUSTOMER: string[] = ["SOLD", "WARRANTY"];

export async function GET(
  _req: NextRequest,
  { params }: { params: { imei: string } }
) {
  const raw = params.imei?.trim() ?? "";
  const digits = raw.replace(/\D/g, "");
  const serial = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const isImei = digits.length === 15 && isValidIMEI(digits);
  const imei = isImei ? digits : serial.length >= 6 ? serial : "";

  if (!imei) {
    return NextResponse.json(
      {
        verified: false,
        error: "IMEI/Serial không hợp lệ",
        hotline: HOTLINE,
      },
      { status: 400 }
    );
  }

  const unit = await db.productUnit.findUnique({
    where: { imei },
    select: {
      status: true,
      product: { select: { name: true } },
      orderItems: {
        // 🆕 ① CHỈ ĐƠN BÁN. Bỏ qua RETURN / IMPORT.
        where: { order: { type: "SALE" } },
        select: {
          warrantyMonths: true,
          warrantyEnd: true,
          order: { select: { createdAt: true } },
        },
        // Đơn bán GẦN NHẤT = chủ hiện tại. Chủ cũ bị bỏ qua hoàn toàn.
        orderBy: { order: { createdAt: "desc" } },
        take: 1,
      },
    },
  });

  // IMEI không có trong hệ thống
  if (!unit) {
    return NextResponse.json({
      verified: false,
      message:
        `Không tìm thấy máy này. Có thể IMEI chưa đúng, hoặc máy chưa được bán tại ${SHOP.name}.`,
      hotline: HOTLINE,
    });
  }

  // 🆕 ② Máy đang ở cửa hàng → KHÔNG có bảo hành hiệu lực.
  //    Đặt TRƯỚC khi đọc orderItems: kể cả máy đã từng bán rồi mua lại,
  //    hễ status không phải SOLD/WARRANTY thì bảo hành cũ vô hiệu.
  if (!OWNED_BY_CUSTOMER.includes(unit.status)) {
    return NextResponse.json({
      verified: true,
      inShop: true, // ← front-end dựa vào cờ này để hiện khối XÁM, không phải khối XANH
      productName: unit.product.name,
      underWarranty: false,
      daysLeft: 0,
      warrantyEnd: null,
      message:
        "Máy này hiện đang ở cửa hàng, chưa xuất hoá đơn cho khách. Bảo hành được kích hoạt kể từ ngày mua.",
      hotline: HOTLINE,
    });
  }

  const lastSale = unit.orderItems[0];

  // Status là SOLD nhưng không tìm thấy đơn bán nào → dữ liệu lệch.
  // Không đoán bừa, không bịa ngày bảo hành. Đẩy khách về hotline.
  if (!lastSale) {
    return NextResponse.json({
      verified: false,
      message:
        "Chưa tra được thông tin bảo hành của máy này. Vui lòng gọi hotline để được hỗ trợ.",
      hotline: HOTLINE,
    });
  }

  // ===== Ngày bắt đầu BH = ngày xuất hoá đơn của LẦN BÁN GẦN NHẤT =====
  const warrantyStart = lastSale.order.createdAt;
  const months = lastSale.warrantyMonths ?? 0;

  // Ngày kết thúc: ưu tiên cột warrantyEnd đã chốt lúc bán.
  // Chưa có (đơn cũ) → tự tính từ ngày mua + số tháng.
  let warrantyEnd: Date | null = lastSale.warrantyEnd ?? null;
  if (!warrantyEnd && months > 0) {
    const d = new Date(warrantyStart);
    d.setMonth(d.getMonth() + months);
    warrantyEnd = d;
  }

  // Số ngày còn lại (làm tròn lên, không âm)
  const daysLeft = warrantyEnd
    ? Math.max(
        0,
        Math.ceil((warrantyEnd.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
      )
    : 0;

  return NextResponse.json({
    verified: true,
    inShop: false,
    productName: unit.product.name,
    purchaseDate: warrantyStart.toISOString(),
    warrantyStart: warrantyStart.toISOString(),
    warrantyEnd: warrantyEnd ? warrantyEnd.toISOString() : null,
    warrantyMonths: months,
    daysLeft,
    underWarranty: daysLeft > 0,
    hotline: HOTLINE,
  });
}