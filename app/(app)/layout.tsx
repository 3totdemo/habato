import { Sidebar } from "@/components/shared/sidebar";
import { MobileNav } from "@/components/shared/mobile-nav";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getMyBranches, getCurrentBranch } from "@/actions/branch";
import DebtAlertBanner from "@/components/shared/debt-alert-banner"

/**
 * Layout cho các trang nội bộ - có Sidebar
 * Lấy vai trò + danh sách chi nhánh + chi nhánh đang chọn
 */
export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const role = (session.user as any).role || "SALES";
  const branches = await getMyBranches();
  const currentBranch = await getCurrentBranch();

  return (
    <div className="flex min-h-screen">
      <Sidebar
        role={role}
        branches={branches}
        currentBranch={currentBranch}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileNav
          role={role}
          branches={branches}
          currentBranch={currentBranch}
        />
        <main className="flex-1 overflow-x-hidden">
          <DebtAlertBanner />
          {children}
        </main>
      </div>
    </div>
  );
}