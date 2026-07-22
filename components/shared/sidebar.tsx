"use client";
import { signOut } from "next-auth/react"
import { LogOut } from "lucide-react"

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { BranchSwitcher } from "./branch-switcher";
import { Logo } from "@/components/shared/logo"
import { Home, ShoppingCart, Receipt, Undo2, Package, PackagePlus, Truck, Users, Wrench, Warehouse, BarChart3, ScrollText, Settings, PhoneCall, Wallet, CalendarClock, HandCoins, Recycle, ClipboardCheck } from "lucide-react";
import { SHOP } from "@/lib/shop-config"

/**
 * Sidebar chính - lọc menu theo 7 vai trò + đổi chi nhánh
 */
const menu = [
  { href: "/dashboard", label: "Tổng quan", icon: Home, roles: ["OWNER"] },
  { href: "/pos", label: "Bán hàng", icon: ShoppingCart, roles: ["OWNER", "ADMIN", "MANAGER", "SALES"] },
  { href: "/orders", label: "Đơn hàng", icon: Receipt, roles: ["OWNER", "ADMIN", "MANAGER", "SALES", "ACCOUNTING", "CSKH"] },
  { href: "/returns", label: "Trả hàng", icon: Undo2, roles: ["OWNER", "ADMIN", "MANAGER", "SALES"] },
  { href: "/products", label: "Hàng hoá", icon: Package, roles: ["OWNER", "ADMIN", "MANAGER", "SALES", "CSKH", "ACCOUNTING", "WAREHOUSE"] },
  { href: "/reservations", label: "Đơn đặt", icon: CalendarClock, roles: ["OWNER", "ADMIN", "MANAGER", "SALES", "CSKH"], },
  { href: "/thu-ho", label: "Thu hộ trả góp", icon: HandCoins, roles: ["OWNER", "ADMIN", "MANAGER", "SALES", "CSKH", "ACCOUNTING"], },
  { href: "/thu-cu", label: "Thu máy cũ", icon: Recycle, roles: ["OWNER", "ADMIN", "MANAGER", "SALES", "WAREHOUSE", "ACCOUNTING"], },
  { href: "/kiem-kho", label: "Kiểm kho", icon: ClipboardCheck, roles: ["OWNER", "ADMIN", "MANAGER", "WAREHOUSE", "ACCOUNTING"], },
  { href: "/customers", label: "Khách hàng", icon: Users, roles: ["OWNER", "ADMIN", "MANAGER", "CSKH", "SALES"], },
  { href: "/warranty", label: SHOP.careBrand, icon: Wrench, roles: ["OWNER", "ADMIN", "MANAGER", "SALES", "CSKH", "WAREHOUSE"] },
  { href: "/inventory", label: "Kho", icon: Warehouse, roles: ["OWNER", "ADMIN", "MANAGER", "WAREHOUSE"] },
  { href: "/purchases", label: "Nhập hàng", icon: PackagePlus, roles: ["OWNER", "ADMIN", "MANAGER", "WAREHOUSE"] },
  { href: "/suppliers", label: "Công nợ NCC", icon: Truck, roles: ["OWNER", "ADMIN", "ACCOUNTING"] },
  { href: "/debts", label: "Nợ khách", icon: Wallet, roles: ["OWNER", "ADMIN", "MANAGER", "ACCOUNTING", "CSKH"] },
  { href: "/reports/sales", label: "Báo cáo", icon: BarChart3, roles: ["OWNER", "ADMIN", "MANAGER", "ACCOUNTING"] },
  { href: "/audit-log", label: "Nhật ký", icon: ScrollText, roles: ["OWNER", "ADMIN", "MANAGER", "ACCOUNTING"] },
  {
    href: "/care",
    label: "Chăm sóc KH",
    icon: PhoneCall,
    roles: ["OWNER", "ADMIN", "MANAGER", "CSKH", "SALES"],
  },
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
};

type Branch = { id: string; name: string; address?: string | null }

export function Sidebar({
  role = "OWNER",
  branches = [],
  currentBranch = null,
}: {
  role?: string
  branches?: Branch[]
  currentBranch?: Branch | null
}) {
  const pathname = usePathname();

  const visible = menu.filter((m) => m.roles.includes(role));

  return (
    <aside className="hidden md:flex md:w-60 md:flex-col md:border-r md:bg-card">
      {/* Logo */}
      <div className="flex h-16 items-center gap-2 border-b px-6">
        <Logo size={36} />
        <div className="flex flex-col leading-tight">
          <span className="text-sm font-bold">{SHOP.name}</span>
          <span className="text-[10px] text-muted-foreground">{SHOP.slogan}</span>
        </div>
      </div>

      <nav className="flex-1 space-y-1 p-3" aria-label="Điều hướng chính">
        {visible.map((item) => {
          const active = pathname === item.href || pathname.startsWith(item.href + "/");
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
                active
                  ? "bg-primary/10 text-primary font-semibold"
                  : "text-foreground hover:bg-secondary"
              )}
              aria-current={active ? "page" : undefined}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Chân sidebar: đổi chi nhánh + vai trò + đăng xuất */}
      <div className="border-t p-3 text-xs text-muted-foreground">
        <BranchSwitcher branches={branches} currentBranch={currentBranch} />

        <p className="mt-2 text-[11px]">
          Vai trò: <span className="font-semibold text-primary">{ROLE_LABEL[role] || role}</span>
        </p>

        <button
          onClick={() => signOut({ callbackUrl: "/login" })}
          className="mt-2 flex items-center gap-2 text-destructive hover:underline"
        >
          <LogOut className="h-3 w-3" /> Đăng xuất
        </button>
      </div>
    </aside>
  );
}