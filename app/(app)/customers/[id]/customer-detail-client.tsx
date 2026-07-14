"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { upsertCustomer } from "@/actions/customer"
import { logManualInteraction, updateCustomerNote } from "@/actions/care"
import { calcProfileScore } from "@/lib/customer-profile"
import { Ban, Check, Save, PhoneCall, StickyNote } from "lucide-react"

/**
 * CỘT PHẢI CỦA HỒ SƠ KHÁCH — nơi CSKH LÀM VIỆC, không phải chỉ đọc
 *
 * 3 việc CSKH cần làm nhất khi mở hồ sơ khách:
 *   1. Bổ sung thông tin còn thiếu (nhất là SINH NHẬT — mỏ vàng bị bỏ trống)
 *   2. Ghi lại cuộc gọi vừa thực hiện (khách gọi ĐẾN, hoặc gọi ngoài danh sách)
 *   3. Ghi chú riêng về khách ("khách khó tính", "chỉ dùng Samsung")
 */
export function CustomerDetailClient({
  customerId,
  phone,
  name: name0,
  birthday: bd0,
  birthdayRefused: refused0,
  address: addr0,
  facebook: fb0,
  email: email0,
  note: note0,
  missing,
}: {
  customerId: string
  phone: string
  name: string
  birthday: string
  birthdayRefused: boolean
  address: string
  facebook: string
  email: string
  note: string
  missing: string[]
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  // ===== Bổ sung hồ sơ =====
  const [name, setName] = useState(name0)
  const [birthday, setBirthday] = useState(bd0)
  const [refused, setRefused] = useState(refused0)
  const [address, setAddress] = useState(addr0)
  const [facebook, setFacebook] = useState(fb0)
  const [email, setEmail] = useState(email0)
  const [savedMsg, setSavedMsg] = useState("")

  // ===== Ghi liên hệ =====
  const [showLog, setShowLog] = useState(false)
  const [channel, setChannel] = useState<"CALL" | "ZALO" | "IN_STORE">("CALL")
  const [content, setContent] = useState("")

  // ===== Ghi chú =====
  const [note, setNote] = useState(note0)

  const liveScore = calcProfileScore({
    phone,
    name,
    birthday: birthday || null,
    birthdayRefused: refused,
    address,
    facebook,
    email,
  })

  function saveProfile() {
    setSavedMsg("")
    startTransition(async () => {
      const r = await upsertCustomer({
        id: customerId,
        phone,
        name,
        birthday: birthday || null,
        birthdayRefused: refused,
        address,
        facebook,
        email,
        strict: false, // sửa hồ sơ → nới lỏng, không ép sinh nhật
      })
      if (r.error) {
        setSavedMsg("❌ " + r.error)
        return
      }
      setSavedMsg("✅ Đã lưu")
      router.refresh()
      setTimeout(() => setSavedMsg(""), 2500)
    })
  }

  function saveNote() {
    startTransition(async () => {
      await updateCustomerNote(customerId, note)
      router.refresh()
    })
  }

  function logCall(outcome: string) {
    if (!content.trim()) {
      alert("Ghi lại khách nói gì — nếu không, lần sau người khác gọi sẽ hỏi lại đúng câu đã hỏi.")
      return
    }
    startTransition(async () => {
      const r = await logManualInteraction({
        customerId,
        channel,
        outcome: outcome as any,
        content,
      })
      if (r.error) {
        alert("Lỗi: " + r.error)
        return
      }
      setContent("")
      setShowLog(false)
      router.refresh()
    })
  }

  return (
    <>
      {/* ═══════ BỔ SUNG HỒ SƠ ═══════ */}
      <Card className={missing.length > 0 ? "border-red-300 p-5" : "p-5"}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">Hồ sơ khách</h2>
          <span
            className={`text-xs font-bold tabular ${
              liveScore >= 75 ? "text-green-700" : "text-red-600"
            }`}
          >
            {liveScore}%
          </span>
        </div>

        {missing.length > 0 && (
          <p className="mb-3 rounded-md bg-red-50 px-2 py-1.5 text-[11px] text-red-700">
            Còn thiếu: <b>{missing.join(" · ")}</b>. Gọi hỏi khách rồi điền vào
            đây.
          </p>
        )}

        <div className="space-y-2.5">
          <div>
            <label className="text-xs text-muted-foreground">Tên khách</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-9"
              placeholder="Nguyễn Văn A"
            />
          </div>

          {/* 🎂 SINH NHẬT — mỏ vàng */}
          <div className="rounded-md border border-amber-200 bg-amber-50/70 p-2">
            <label className="text-xs font-semibold text-amber-900">
              🎂 Sinh nhật
            </label>
            <div className="mt-1 flex gap-1.5">
              <Input
                type="date"
                value={birthday}
                disabled={refused}
                onChange={(e) => {
                  setBirthday(e.target.value)
                  if (e.target.value) setRefused(false)
                }}
                className="h-9 flex-1 bg-background text-xs"
              />
              <Button
                type="button"
                size="sm"
                variant={refused ? "default" : "outline"}
                className="h-9 shrink-0 px-2 text-[11px]"
                onClick={() => {
                  const n = !refused
                  setRefused(n)
                  if (n) setBirthday("")
                }}
              >
                {refused ? (
                  <>
                    <Check className="mr-0.5 h-3 w-3" /> Đã hỏi
                  </>
                ) : (
                  <>
                    <Ban className="mr-0.5 h-3 w-3" /> Từ chối
                  </>
                )}
              </Button>
            </div>
          </div>

          <div>
            <label className="text-xs text-muted-foreground">Địa chỉ</label>
            <Input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="h-9"
            />
          </div>

          <div>
            <label className="text-xs text-muted-foreground">Zalo / Facebook</label>
            <Input
              value={facebook}
              onChange={(e) => setFacebook(e.target.value)}
              className="h-9"
            />
          </div>

          <div>
            <label className="text-xs text-muted-foreground">Email</label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-9"
            />
          </div>

          <Button
            onClick={saveProfile}
            disabled={pending}
            size="sm"
            className="w-full gap-1"
          >
            <Save className="h-3.5 w-3.5" />
            {pending ? "Đang lưu..." : "Lưu hồ sơ"}
          </Button>

          {savedMsg && (
            <p className="text-center text-xs font-medium">{savedMsg}</p>
          )}
        </div>
      </Card>

      {/* ═══════ GHI NHẬN LIÊN HỆ ═══════ */}
      <Card className="p-5">
        <h2 className="mb-3 flex items-center gap-2 font-semibold">
          <PhoneCall className="h-4 w-4 text-primary" /> Vừa liên hệ khách?
        </h2>

        {!showLog ? (
          <Button
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => setShowLog(true)}
          >
            + Ghi lại cuộc liên hệ
          </Button>
        ) : (
          <div className="space-y-2">
            <div className="flex gap-1">
              {(["CALL", "ZALO", "IN_STORE"] as const).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChannel(ch)}
                  className={`flex-1 rounded-md px-2 py-1.5 text-[11px] font-semibold transition ${
                    channel === ch
                      ? "bg-primary text-primary-foreground"
                      : "bg-secondary hover:bg-secondary/70"
                  }`}
                >
                  {ch === "CALL"
                    ? "📞 Gọi"
                    : ch === "ZALO"
                    ? "💬 Zalo"
                    : "🏪 Tại shop"}
                </button>
              ))}
            </div>

            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Khách nói gì? VD: Đang cân nhắc đổi iPhone 16, hẹn tuần sau qua xem máy."
              rows={3}
              className="w-full rounded-md border border-input bg-background p-2 text-xs"
            />

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={pending}
                onClick={() => logCall("CONVERTED")}
                className="rounded-md bg-green-600 px-2 py-1.5 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-50"
              >
                ✅ Chốt đơn
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => logCall("INTERESTED")}
                className="rounded-md bg-blue-600 px-2 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                👍 Quan tâm
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => logCall("NOT_NOW")}
                className="rounded-md bg-secondary px-2 py-1.5 text-xs font-semibold hover:bg-secondary/70 disabled:opacity-50"
              >
                🕐 Chưa cần
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => logCall("NO_ANSWER")}
                className="rounded-md bg-secondary px-2 py-1.5 text-xs font-semibold hover:bg-secondary/70 disabled:opacity-50"
              >
                📵 Không nghe
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowLog(false)}
              className="w-full text-center text-[11px] text-muted-foreground hover:underline"
            >
              Huỷ
            </button>
          </div>
        )}
      </Card>

      {/* ═══════ GHI CHÚ ═══════ */}
      <Card className="p-5">
        <h2 className="mb-2 flex items-center gap-2 font-semibold">
          <StickyNote className="h-4 w-4 text-primary" /> Ghi chú riêng
        </h2>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onBlur={saveNote}
          placeholder='VD: "Khách hay trả giá", "Chỉ dùng Samsung", "Gọi sau 19h"'
          rows={3}
          className="w-full rounded-md border border-input bg-background p-2 text-xs"
        />
        <p className="mt-1 text-[10px] text-muted-foreground">
          Tự lưu khi bấm ra ngoài. Ghi chú này hiện luôn ở trang CSKH khi gọi.
        </p>
      </Card>
    </>
  )
}