"use client"
// components/shared/mobile-nav.tsx  (FILE MỚI)
// Thanh trên + nút ☰ + ngăn kéo trượt — CHỈ hiện trên điện thoại (md:hidden).
// Menu giống hệt sidebar, lọc theo vai trò.
import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { signOut } from "next-auth/react"
import { cn } from "@/lib/utils"
import { BranchSwitcher } from "./branch-switcher"
import { Logo } from "@/components/shared/logo"
import { SHOP } from "@/lib/shop-config"
import {
  Menu,
  X,
  LogOut,
  Home,
  ShoppingCart,
  Receipt,
  Undo2,
  Package,
  PackagePlus,
  Truck,
  Users,
  Wrench,
  Warehouse,
  BarChart3,
  ScrollText,
  Settings,
  PhoneCall,
  Wallet,
  CalendarClock,
  HandCoins,
  Recycle,
  ClipboardCheck,
} from "lucide-react"

const menu = [
  { href: "/dashboard", label: "Tổng quan", icon: Home, roles: ["OWNER"] },
  { href: "/pos", label: "Bán hàng", icon: ShoppingCart, roles: ["OWNER", "ADMIN", "MANAGER", "SALES"] },
  { href: "/orders", label: "Đơn hàng", icon: Receipt, roles: ["OWNER", "ADMIN", "MANAGER", "SALES", "ACCOUNTING", "CSKH"] },
  { href: "/returns", label: "Trả hàng", icon: Undo2, roles: ["OWNER", "ADMIN", "MANAGER", "SALES"] },
  { href: "/products", label: "Hàng hoá", icon: Package, roles: ["OWNER", "ADMIN", "MANAGER", "SALES", "CSKH", "ACCOUNTING", "WAREHOUSE"] },
  { href: "/reservations", label: "Đơn đặt", icon: CalendarClock, roles: ["OWNER", "ADMIN", "MANAGER", "SALES", "CSKH"] },
  { href: "/thu-ho", label: "Thu hộ trả góp", icon: HandCoins, roles: ["OWNER", "ADMIN", "MANAGER", "SALES", "CSKH", "ACCOUNTING"] },
  { href: "/thu-cu", label: "Thu máy cũ", icon: Recycle, roles: ["OWNER", "ADMIN", "MANAGER", "SALES", "WAREHOUSE", "ACCOUNTING"] },
  { href: "/kiem-kho", label: "Kiểm kho", icon: ClipboardCheck, roles: ["OWNER", "ADMIN", "MANAGER", "WAREHOUSE", "ACCOUNTING"] },
  { href: "/customers", label: "Khách hàng", icon: Users, roles: ["OWNER", "ADMIN", "MANAGER", "CSKH", "SALES"] },
  { href: "/warranty", label: SHOP.careBrand, icon: Wrench, roles: ["OWNER", "ADMIN", "MANAGER", "SALES", "CSKH", "WAREHOUSE"] },
  { href: "/inventory", label: "Kho", icon: Warehouse, roles: ["OWNER", "ADMIN", "MANAGER", "WAREHOUSE"] },
  { href: "/purchases", label: "Nhập hàng", icon: PackagePlus, roles: ["OWNER", "ADMIN", "MANAGER", "WAREHOUSE"] },
  { href: "/suppliers", label: "Công nợ NCC", icon: Truck, roles: ["OWNER", "ADMIN", "ACCOUNTING"] },
  { href: "/debts", label: "Nợ khách", icon: Wallet, roles: ["OWNER", "ADMIN", "MANAGER", "ACCOUNTING", "CSKH"] },
  { href: "/reports/sales", label: "Báo cáo", icon: BarChart3, roles: ["OWNER", "ADMIN", "MANAGER", "ACCOUNTING"] },
  { href: "/audit-log", label: "Nhật ký", icon: ScrollText, roles: ["OWNER", "ADMIN", "MANAGER", "ACCOUNTING"] },
  { href: "/care", label: "Chăm sóc KH", icon: PhoneCall, roles: ["OWNER", "ADMIN", "MANAGER", "CSKH", "SALES"] },
  { href: "/settings", label: "Cài đặt", icon: Settings, roles: ["OWNER", "ADMIN"] },
]

const ROLE_LABEL: any = {
  OWNER: "Chủ shop",
  ADMIN: "Quản trị tổng",
  MANAGER: "Quản lý CN",
  SALES: "Nhân viên bán",
  CSKH: "Chăm sóc KH",
  ACCOUNTING: "Kế toán",
  WAREHOUSE: "Nhân viên kho",
}

type Branch = { id: string; name: string; address?: string | null }

export function MobileNav({
  role = "OWNER",
  branches = [],
  currentBranch = null,
}: {
  role?: string
  branches?: Branch[]
  currentBranch?: Branch | null
}) {
  const [open, setOpen] = useState(false)
  const pathname = usePathname()
  const visible = menu.filter((m) => m.roles.includes(role))

  return (
    <>
      {/* Thanh trên — chỉ hiện trên điện thoại */}
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b bg-card px-4 md:hidden">
        <div className="flex items-center gap-2">
          <Logo size={28} />
          <span className="text-sm font-bold">{SHOP.name}</span>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Mở menu"
          className="rounded-md p-2 hover:bg-secondary"
        >
          <Menu className="h-6 w-6" />
        </button>
      </header>

      {/* Ngăn kéo (drawer) */}
      {open && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div className="absolute left-0 top-0 flex h-full w-72 max-w-[85%] flex-col bg-card shadow-xl">
            <div className="flex h-14 items-center justify-between border-b px-4">
              <div className="flex items-center gap-2">
                <Logo size={28} />
                <span className="text-sm font-bold">{SHOP.name}</span>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Đóng menu"
                className="rounded-md p-2 hover:bg-secondary"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav
              className="flex-1 space-y-1 overflow-y-auto p-3"
              aria-label="Điều hướng"
            >
              {visible.map((item) => {
                const active =
                  pathname === item.href ||
                  pathname.startsWith(item.href + "/")
                const Icon = item.icon
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-md px-3 py-3 text-base transition-colors",
                      active
                        ? "bg-primary/10 font-semibold text-primary"
                        : "text-foreground hover:bg-secondary"
                    )}
                    aria-current={active ? "page" : undefined}
                  >
                    <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                )
              })}
            </nav>

            <div className="border-t p-3 text-xs text-muted-foreground">
              <BranchSwitcher branches={branches} currentBranch={currentBranch} />
              <p className="mt-2 text-[11px]">
                Vai trò:{" "}
                <span className="font-semibold text-primary">
                  {ROLE_LABEL[role] || role}
                </span>
              </p>
              <button
                type="button"
                onClick={() => signOut({ callbackUrl: "/login" })}
                className="mt-2 flex items-center gap-2 text-destructive hover:underline"
              >
                <LogOut className="h-4 w-4" /> Đăng xuất
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}