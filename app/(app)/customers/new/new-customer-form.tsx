"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { createCustomer } from "@/actions/customer"
import { PhoneExistsWarning } from "@/components/shared/customer-profile-gap"
import {
  User,
  Phone,
  Mail,
  MapPin,
  Cake,
  CreditCard,
  Facebook,
  Info,
} from "lucide-react"

export function NewCustomerForm() {
  const router = useRouter()

  // Trường bắt buộc
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [email, setEmail] = useState("")
  const [birthday, setBirthday] = useState("")
  const [address, setAddress] = useState("")

  // Trường tuỳ chọn
  const [gender, setGender] = useState("")
  const [cccd, setCccd] = useState("")
  const [facebook, setFacebook] = useState("")
  const [note, setNote] = useState("")

  const [error, setError] = useState("")
  const [phoneTaken, setPhoneTaken] = useState(false)
  const [success, setSuccess] = useState("")
  const [pending, startTransition] = useTransition()

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    setSuccess("")

    startTransition(async () => {
      const result = await createCustomer({
        name,
        phone,
        email,
        birthday: birthday || undefined,
        address,
        gender: gender || undefined,
        cccd: cccd || undefined,
        facebook: facebook || undefined,
        note: note || undefined,
      })
      if (result.error) {
        setError(result.error)
      } else {
        setSuccess(`✓ Đã tạo khách "${name}"! Đang chuyển...`)
        setTimeout(() => router.push(`/customers`), 1500)
      }
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Thông tin bắt buộc */}
      <div>
        <p className="mb-3 text-sm font-semibold uppercase text-muted-foreground">
          Thông tin bắt buộc <span className="text-destructive">*</span>
        </p>
        <div className="grid grid-cols-2 gap-4">
          <div className="col-span-2">
            <label className="text-sm font-medium flex items-center gap-1">
              <User className="h-3 w-3" /> Họ và tên{" "}
              <span className="text-destructive">*</span>
            </label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="VD: Nguyễn Văn A"
              autoFocus
              required
            />
          </div>

          <div>
            <label className="text-sm font-medium flex items-center gap-1">
              <Phone className="h-3 w-3" /> Số điện thoại{" "}
              <span className="text-destructive">*</span>
            </label>
            <Input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0912345678"
              inputMode="tel"
              required
            />
            <PhoneExistsWarning phone={phone} onExists={setPhoneTaken} />
            <p className="text-xs text-muted-foreground mt-1">
              10 số, bắt đầu bằng 0
            </p>
          </div>

          <div>
            <label className="text-sm font-medium flex items-center gap-1">
              <Mail className="h-3 w-3" /> Email{" "}
              <span className="text-destructive">*</span>
            </label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="khach@example.com"
              required
            />
          </div>

          <div>
            <label className="text-sm font-medium flex items-center gap-1">
              <Cake className="h-3 w-3" /> Ngày sinh
            </label>
            <Input
              type="date"
              value={birthday}
              onChange={(e) => setBirthday(e.target.value)}
            />
            <p className="text-xs text-muted-foreground mt-1">
              Để tự động gửi lời chúc
            </p>
          </div>

          <div>
            <label className="text-sm font-medium">Giới tính</label>
            <select
              value={gender}
              onChange={(e) => setGender(e.target.value)}
              className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">— Không xác định —</option>
              <option value="MALE">Nam</option>
              <option value="FEMALE">Nữ</option>
              <option value="OTHER">Khác</option>
            </select>
          </div>

          <div className="col-span-2">
            <label className="text-sm font-medium flex items-center gap-1">
              <MapPin className="h-3 w-3" /> Địa chỉ{" "}
              <span className="text-destructive">*</span>
            </label>
            <Input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/TP"
              required
            />
          </div>
        </div>
      </div>

      {/* Thông tin tuỳ chọn */}
      <div>
        <p className="mb-3 text-sm font-semibold uppercase text-muted-foreground">
          Thông tin bổ sung
        </p>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="text-sm font-medium flex items-center gap-1">
              <CreditCard className="h-3 w-3" /> Số CCCD
            </label>
            <Input
              value={cccd}
              onChange={(e) => setCccd(e.target.value)}
              placeholder="0123456789xx"
              className="font-mono"
            />
            <p className="text-xs text-muted-foreground mt-1">
              Cần khi bán trả góp, xuất hoá đơn VAT
            </p>
          </div>

          <div>
            <label className="text-sm font-medium flex items-center gap-1">
              <Facebook className="h-3 w-3" /> Tên Facebook
            </label>
            <Input
              value={facebook}
              onChange={(e) => setFacebook(e.target.value)}
              placeholder="facebook.com/username hoặc @username"
            />
          </div>

          <div className="col-span-2">
            <label className="text-sm font-medium">Ghi chú</label>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              placeholder="VD: Khách thân, giới thiệu bởi anh Tuấn..."
              className="w-full rounded-md border border-input bg-background p-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
        </div>
      </div>

      {/* Info */}
      <div className="rounded-md bg-secondary/30 p-3 flex items-start gap-2 text-sm">
        <Info className="h-4 w-4 shrink-0 mt-0.5 text-muted-foreground" />
        <p className="text-muted-foreground">
          Sau khi tạo, khách sẽ xuất hiện ở <b>/customers</b>. Nếu khách quay lại
          mua hàng, chỉ cần nhập SĐT ở POS là auto load thông tin.
        </p>
      </div>

      {/* Error + Success */}
      {error && (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-md border border-green-300 bg-green-50 p-3 text-sm text-green-700 font-semibold">
          {success}
        </div>
      )}

      {/* Buttons */}
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => router.push("/customers")}
        >
          Huỷ
        </Button>
        <Button type="submit" size="lg" disabled={pending || phoneTaken} className="flex-1">
          {pending ? "Đang tạo..." : "Lưu khách hàng"}
        </Button>
      </div>
    </form>
  )
}