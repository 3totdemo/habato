"use client"

import { formatVND, formatIMEI } from "@/lib/utils"
import { numberToWords } from "@/lib/number-to-words"
import { SHOP } from "@/lib/shop-config"

interface ReceiptProps {
  order: {
    code: string
    createdAt: Date
    subtotal: number
    discount: number
    /** 🆕 TÍCH ĐIỂM */
    pointsUsed?: number
    pointsValue?: number
    pointsEarned?: number
    pointsBalance?: number
    total: number
    paymentMethod: string
    cashAmount?: number | null
    transferAmount?: number | null
  }
  items: Array<{
    productName: string
    imei: string | null
    qty: number
    price: number
    warrantyMonths: number
  }>
  customer?: { name: string; phone: string; address?: string | null } | null
  branch: { name: string; address: string; phone: string }
  staff: { name: string }
}

// Nhãn tiếng Việt cho phương thức thanh toán
const PAYMENT_LABEL: any = {
  CASH: "Tiền mặt",
  TRANSFER: "Chuyển khoản",
  CARD: "Thẻ",
  MIXED: "Tiền mặt + Chuyển khoản",
}

export function Receipt80mm({
  order,
  items,
  customer,
  branch,
  staff,
}: ReceiptProps) {
  // Tính ngày hết hạn bảo hành cho từng món
  function warrantyEnd(months: number): string {
    if (!months) return ""
    const d = new Date(order.createdAt)
    d.setMonth(d.getMonth() + months)
    return d.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })
  }

  return (
    <div
      className="receipt-80mm mx-auto p-2 font-mono text-xs leading-tight text-black"
      style={{ width: "72mm" }}
    >
      {/* ===== HEADER: THÔNG TIN SHOP ===== */}
      <div className="text-center">
        <div className="text-base font-bold tracking-wide">{SHOP.name.toUpperCase()}</div>
        <div className="text-[10px] italic">{SHOP.slogan}</div>
        <div className="mt-1 text-[10px] font-semibold">{branch.name}</div>
        <div className="text-[10px]">{branch.address}</div>
        <div className="text-[10px]">ĐT: {branch.phone}</div>
      </div>

      <div className="my-2 border-t-2 border-black" />

      {/* ===== TIÊU ĐỀ HÓA ĐƠN ===== */}
      <div className="text-center">
        <div className="text-sm font-bold">HÓA ĐƠN BÁN HÀNG</div>
        <div className="text-[10px]">Số: {order.code}</div>
        <div className="text-[10px]">
          {new Date(order.createdAt).toLocaleString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh", // giờ Việt Nam — máy chủ chạy UTC
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          })}
        </div>
      </div>

      <div className="my-1 border-t border-dashed border-black" />

      {/* ===== THÔNG TIN KHÁCH ===== */}
      <div className="text-[11px]">
        <div>
          <span className="font-semibold">Khách hàng:</span>{" "}
          {customer?.name || "Khách lẻ"}
        </div>
        {customer?.phone && (
          <div>
            <span className="font-semibold">SĐT:</span> {customer.phone}
          </div>
        )}
        {customer?.address && (
          <div>
            <span className="font-semibold">Địa chỉ:</span> {customer.address}
          </div>
        )}
        <div>
          <span className="font-semibold">Nhân viên:</span> {staff.name}
        </div>
      </div>

      <div className="my-1 border-t border-dashed border-black" />

      {/* ===== DANH SÁCH SẢN PHẨM ===== */}
      <div className="mb-1 flex justify-between text-[10px] font-bold uppercase">
        <span>Sản phẩm</span>
        <span>Thành tiền</span>
      </div>
      <div className="border-t border-black" />

      {items.map((item, i) => (
        <div key={i} className="my-1.5">
          <div className="font-semibold">{item.productName}</div>
          {item.imei ? (
            <div className="text-[10px]">IMEI: {formatIMEI(item.imei)}</div>
          ) : (
            <div className="text-[10px] italic">Phụ kiện</div>
          )}
          <div className="flex justify-between">
            <span className="text-[11px]">
              {item.qty} × {formatVND(item.price)}
            </span>
            <span className="font-semibold">
              {formatVND(item.price * item.qty)}
            </span>
          </div>
          {item.warrantyMonths > 0 && (
            <div className="text-[10px]">
              BH {item.warrantyMonths} tháng · đến{" "}
              {warrantyEnd(item.warrantyMonths)}
            </div>
          )}
        </div>
      ))}

      <div className="my-1 border-t border-dashed border-black" />

      {/* ===== TỔNG KẾT ===== */}
      <div className="text-[11px]">
        <div className="flex justify-between">
          <span>Tạm tính:</span>
          <span>{formatVND(order.subtotal)}</span>
        </div>
        {/* 🆕 Khách trả một phần bằng điểm */}
        {(order.pointsValue ?? 0) > 0 && (
          <div className="flex justify-between">
            <span>Dùng {order.pointsUsed} điểm:</span>
            <span>- {formatVND(order.pointsValue ?? 0)}</span>
          </div>
        )}

        {order.discount > 0 && (
          <div className="flex justify-between">
            <span>Chiết khấu:</span>
            <span>- {formatVND(order.discount)}</span>
          </div>
        )}
      </div>

      <div className="my-1 border-t border-black" />

      <div className="flex justify-between text-sm font-bold">
        <span>TỔNG CỘNG:</span>
        <span>{formatVND(order.total)}</span>
      </div>

      {/* Số tiền bằng chữ */}
      <div className="mt-1 text-[10px] italic">
        ({numberToWords(order.total)})
      </div>

      {/* 🆕 ĐIỂM THƯỞNG — thứ khách mang về nhà và nhớ tới shop */}
      {((order.pointsEarned ?? 0) > 0 || (order.pointsBalance ?? 0) > 0) && (
        <>
          <div className="my-1 border-t border-dashed border-black" />
          <div className="border border-black p-1.5 text-center">
            {(order.pointsEarned ?? 0) > 0 && (
              <div className="text-[11px]">
                Lần này cộng <b>+{order.pointsEarned} điểm</b>
              </div>
            )}
            {(order.pointsBalance ?? 0) > 0 && (
              <div className="text-sm font-bold">
                Tổng điểm: {order.pointsBalance}
              </div>
            )}
            <div className="text-[9px]">
              Điểm dùng để giảm giá lần mua sau · hạn 12 tháng
            </div>
          </div>
        </>
      )}

      <div className="my-1 border-t border-dashed border-black" />

      {/* ===== THANH TOÁN ===== */}
      <div className="text-[11px]">
        <div className="font-semibold">
          Thanh toán: {PAYMENT_LABEL[order.paymentMethod] || order.paymentMethod}
        </div>
        {order.paymentMethod === "MIXED" && (
          <>
            <div className="flex justify-between pl-2">
              <span>· Tiền mặt:</span>
              <span>{formatVND(order.cashAmount || 0)}</span>
            </div>
            <div className="flex justify-between pl-2">
              <span>· Chuyển khoản:</span>
              <span>{formatVND(order.transferAmount || 0)}</span>
            </div>
          </>
        )}
      </div>

      <div className="my-2 border-t-2 border-black" />

      {/* ===== ĐIỀU KHOẢN BẢO HÀNH ===== */}
      <div className="text-[9px] leading-snug">
        <div className="mb-1 text-center text-[10px] font-bold uppercase">
          Chính sách bảo hành
        </div>

        <div className="font-bold">1. Phạm vi bảo hành</div>
        <div className="mb-1">
          Bảo hành lỗi kỹ thuật do nhà sản xuất trong thời hạn ghi trên hóa
          đơn. Phụ kiện đi kèm bảo hành 06 tháng.
        </div>

        <div className="font-bold">2. Không bảo hành các trường hợp</div>
        <div className="mb-1">
          · Rơi vỡ, va đập, cong vênh, biến dạng máy
          <br />· Vào nước, ẩm ướt, chập cháy do người dùng
          <br />· Màn hình hiển thị, Face ID, cảm ứng (trừ lỗi NSX trong 30
          ngày đầu)
          <br />· Máy đã can thiệp sửa chữa bên ngoài, mất tem niêm phong
        </div>

        <div className="font-bold">3. Hỗ trợ pin</div>
        <div className="mb-1">
          Hỗ trợ 30–50% giá trị pin trong thời gian bảo hành.
        </div>

        <div className="font-bold">4. Đổi trả</div>
        <div className="mb-1">
          Khách trả máy trong 15 ngày đầu: khấu trừ 15–20% giá trị sản phẩm.
          Ngoài thời gian trên, thương lượng theo tình trạng máy.
        </div>

        <div className="font-bold">5. Lưu ý</div>
        <div>
          Vui lòng giữ hóa đơn và tem niêm phong để được bảo hành. Kiểm tra kỹ
          máy và phụ kiện trước khi rời cửa hàng.
        </div>
      </div>

      <div className="my-2 border-t border-dashed border-black" />

      {/* ===== FOOTER ===== */}
      <div className="text-center text-[10px]">
        <div className="font-bold">TRA CỨU BẢO HÀNH ONLINE</div>
        <div className="font-bold">{SHOP.domain}/tra-cuu-imei</div>
        <div className="mt-2 text-[11px] font-semibold">
          Cảm ơn quý khách — Hẹn gặp lại!
        </div>
      </div>
    </div>
  )
}