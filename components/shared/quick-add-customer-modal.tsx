"use client"

import { useState, useTransition } from "react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { createCustomer } from "@/actions/customer"
import { calcProfileScore, profileLabel } from "@/lib/customer-profile"
import {
  User,
  Phone,
  Mail,
  MapPin,
  Cake,
  CreditCard,
  Facebook,
  X,
  Ban,
  Check,
} from "lucide-react"

/**
 * THÊM KHÁCH NHANH — bản có KỶ LUẬT DỮ LIỆU
 *
 * ĐÃ SỬA so với bản cũ:
 *   ❌ Email BẮT BUỘC  → khách VN mua điện thoại hầu như không cho email
 *                        → nhân viên gõ "a@a.com" → data rác
 *   ❌ Địa chỉ BẮT BUỘC → gõ "Hà Nội" cho xong
 *   ❌ Sinh nhật ép cứng, không lối thoát → gõ đại 01/01/1990
 *                        → gọi chúc mừng sai ngày = MẤT UY TÍN SHOP
 *   ❌ phone.replace(/\D/g,"") → không chuẩn hoá, "+84912..." tách thành khách khác
 *
 * BÂY GIỜ:
 *   ✅ BẮT BUỘC: SĐT · Tên · Sinh nhật (có nút "Khách từ chối" làm van xả)
 *   ✅ TUỲ CHỌN: Email · Địa chỉ · Zalo/FB · CCCD · Giới tính
 *   ✅ Thanh điểm hồ sơ hiện ngay — nhân viên thấy mình đang ở đâu
 */
export function QuickAddCustomerModal({
  defaultPhone = "",
  onCreated,
  onClose,
}: {
  defaultPhone?: string
  onCreated: (customer: { id: string; name: string; phone: string }) => void
  onClose: () => void
}) {
  // ===== BẮT BUỘC =====
  const [name, setName] = useState("")
  const [phone, setPhone] = useState(defaultPhone)
  const [birthday, setBirthday] = useState("")
  const [birthdayRefused, setBirthdayRefused] = useState(false)

  // ===== TUỲ CHỌN =====
  const [address, setAddress] = useState("")
  const [facebook, setFacebook] = useState("")
  const [email, setEmail] = useState("")
  const [gender, setGender] = useState("")
  const [cccd, setCccd] = useState("")

  const [error, setError] = useState("")
  const [pending, startTransition] = useTransition()

  // Điểm hồ sơ cập nhật ngay khi gõ — tạo động lực trực tiếp
  const score = calcProfileScore({
    phone,
    name,
    birthday: birthday || null,
    birthdayRefused,
    address,
    facebook,
    email,
  })
  const label = profileLabel(score)

  const canSave =
    phone.replace(/\D/g, "").length >= 9 &&
    name.trim().length >= 2 &&
    (birthday !== "" || birthdayRefused)

  function toggleRefused() {
    const next = !birthdayRefused
    setBirthdayRefused(next)
    if (next) setBirthday("") // chọn "từ chối" thì xoá ngày đã gõ
  }

  function handleSave() {
    setError("")
    startTransition(async () => {
      const result = await createCustomer({
        name,
        phone,
        birthday: birthday || undefined,
        birthdayRefused,
        address: address || undefined,
        facebook: facebook || undefined,
        email: email || undefined,
        gender: gender || undefined,
        cccd: cccd || undefined,
      })

      if (result.error) {
        setError(result.error)
        return
      }
      onCreated({
        id: result.customerId!,
        name: name.trim(),
        phone: phone.replace(/\D/g, ""),
      })
    })
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-y-auto rounded-lg bg-background shadow-xl max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ===== HEADER + THANH ĐIỂM HỒ SƠ ===== */}
        <div className="sticky top-0 z-10 border-b bg-background px-5 py-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-bold">
              <User className="h-4 w-4 text-primary" /> Thêm khách hàng mới
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-2 flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
              <div
                className={`h-full transition-all ${
                  score >= 85
                    ? "bg-green-600"
                    : score >= 65
                    ? "bg-blue-600"
                    : score >= 45
                    ? "bg-amber-500"
                    : "bg-red-500"
                }`}
                style={{ width: `${score}%` }}
              />
            </div>
            <span className={`text-xs font-bold ${label.color}`}>
              Hồ sơ {score}% · {label.text}
            </span>
          </div>
        </div>

        {/* ===== BODY ===== */}
        <div className="space-y-4 p-5">
          <p className="text-xs font-semibold uppercase text-muted-foreground">
            Bắt buộc <span className="text-destructive">*</span>
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="flex items-center gap-1 text-sm font-medium">
                <Phone className="h-3 w-3" /> Số điện thoại{" "}
                <span className="text-destructive">*</span>
              </label>
              <Input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0912345678"
                inputMode="tel"
                autoFocus={!defaultPhone}
                className="font-mono"
              />
            </div>

            <div>
              <label className="flex items-center gap-1 text-sm font-medium">
                <User className="h-3 w-3" /> Họ và tên{" "}
                <span className="text-destructive">*</span>
              </label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nguyễn Văn A"
                autoFocus={!!defaultPhone}
              />
            </div>

            {/* ===== SINH NHẬT — có VAN XẢ ===== */}
            <div className="col-span-2 rounded-md border border-amber-200 bg-amber-50/60 p-3">
              <label className="flex items-center gap-1 text-sm font-medium text-amber-900">
                <Cake className="h-3.5 w-3.5" /> Ngày sinh{" "}
                <span className="text-destructive">*</span>
              </label>

              <div className="mt-1 flex gap-2">
                <Input
                  type="date"
                  value={birthday}
                  disabled={birthdayRefused}
                  onChange={(e) => {
                    setBirthday(e.target.value)
                    if (e.target.value) setBirthdayRefused(false)
                  }}
                  className="flex-1 bg-background"
                />
                <Button
                  type="button"
                  variant={birthdayRefused ? "default" : "outline"}
                  onClick={toggleRefused}
                  className="shrink-0 gap-1 text-xs"
                >
                  {birthdayRefused ? (
                    <>
                      <Check className="h-3 w-3" /> Đã ghi nhận
                    </>
                  ) : (
                    <>
                      <Ban className="h-3 w-3" /> Khách từ chối
                    </>
                  )}
                </Button>
              </div>

              <p className="mt-1.5 text-[11px] text-amber-800">
                {birthdayRefused
                  ? "✓ Đã ghi nhận khách không cho sinh nhật — bạn vẫn được đủ điểm vì đã HỎI."
                  : "🎂 Cớ gọi điện tự nhiên nhất trong năm. Hãy hỏi khách. Nếu khách không cho, bấm nút bên cạnh — ĐỪNG gõ ngày đại."}
              </p>
            </div>
          </div>

          <p className="pt-1 text-xs font-semibold uppercase text-muted-foreground">
            Bổ sung — có thì tốt, không có vẫn lưu được
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="flex items-center gap-1 text-sm font-medium">
                <MapPin className="h-3 w-3" /> Địa chỉ
              </label>
              <Input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Số nhà, đường, phường, quận, tỉnh/TP"
              />
            </div>

            <div>
              <label className="flex items-center gap-1 text-sm font-medium">
                <Facebook className="h-3 w-3" /> Zalo / Facebook
              </label>
              <Input
                value={facebook}
                onChange={(e) => setFacebook(e.target.value)}
                placeholder="0912345678 hoặc @username"
              />
            </div>

            <div>
              <label className="flex items-center gap-1 text-sm font-medium">
                <Mail className="h-3 w-3" /> Email
              </label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Không bắt buộc"
              />
            </div>

            <div>
              <label className="text-sm font-medium">Giới tính</label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">— Không xác định —</option>
                <option value="MALE">Nam</option>
                <option value="FEMALE">Nữ</option>
                <option value="OTHER">Khác</option>
              </select>
            </div>

            <div>
              <label className="flex items-center gap-1 text-sm font-medium">
                <CreditCard className="h-3 w-3" /> Số CCCD
              </label>
              <Input
                value={cccd}
                onChange={(e) => setCccd(e.target.value)}
                placeholder="Không bắt buộc"
                className="font-mono"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </div>
          )}
        </div>

        {/* ===== FOOTER ===== */}
        <div className="sticky bottom-0 flex gap-2 border-t bg-background px-5 py-3">
          <Button type="button" variant="outline" onClick={onClose}>
            Huỷ
          </Button>
          <Button
            type="button"
            className="flex-1"
            onClick={handleSave}
            disabled={pending || !canSave}
          >
            {pending
              ? "Đang lưu..."
              : !canSave
              ? "Cần: SĐT · Tên · Sinh nhật"
              : "Lưu khách hàng"}
          </Button>
        </div>
      </div>
    </div>
  )
}