import Link from "next/link"
import { auth } from "@/auth"
import { Card } from "@/components/ui/card"
import { Settings, UsersRound, ChevronRight } from "lucide-react"

export const dynamic = "force-dynamic"

export default async function SettingsPage() {
  const session = await auth()
  const role = (session?.user as any)?.role

  const items = [
    {
      href: "/settings/users",
      icon: UsersRound,
      title: "Quản lý nhân viên",
      desc: "Thêm, sửa vai trò, gán chi nhánh, khóa tài khoản",
      roles: ["OWNER", "ADMIN"],
    },
  ]

  const visible = items.filter((i) => i.roles.includes(role))

  return (
    <div className="p-6 max-w-3xl mx-auto">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
          <Settings className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">Cài đặt</h1>
          <p className="text-sm text-muted-foreground">
            Quản trị hệ thống 3 Tốt Mobile
          </p>
        </div>
      </div>

      <div className="space-y-3">
        {visible.map((item) => {
          const Icon = item.icon
          return (
            <Link key={item.href} href={item.href}>
              <Card className="p-4 flex items-center gap-4 transition-colors hover:border-primary hover:bg-secondary/30">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary">
                  <Icon className="h-5 w-5 text-primary" />
                </div>
                <div className="flex-1">
                  <p className="font-semibold">{item.title}</p>
                  <p className="text-sm text-muted-foreground">{item.desc}</p>
                </div>
                <ChevronRight className="h-4 w-4 text-muted-foreground" />
              </Card>
            </Link>
          )
        })}
      </div>
    </div>
  )
}