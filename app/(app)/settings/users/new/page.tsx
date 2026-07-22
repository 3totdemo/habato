import Link from "next/link"
import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { getBranchesList } from "@/actions/user"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { UserForm } from "../user-form"
import { ArrowLeft, UserPlus } from "lucide-react"

export const dynamic = "force-dynamic"

export default async function NewUserPage() {
  const session = await auth()
  const role = (session?.user as any)?.role

  if (role !== "OWNER" && role !== "ADMIN") {
    redirect("/settings")
  }

  const branches = await getBranchesList()

  return (
    <div className="p-6 max-w-2xl mx-auto">
      <div className="mb-6 flex items-center gap-3">
        <Button asChild variant="ghost" size="icon">
          <Link href="/settings/users">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div className="flex items-center gap-3 flex-1">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
            <UserPlus className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Thêm nhân viên</h1>
            <p className="text-sm text-muted-foreground">
              Tạo tài khoản, gán vai trò và chi nhánh
            </p>
          </div>
        </div>
      </div>

      <Card className="p-4 md:p-6">
        <UserForm branches={branches} currentUserRole={role} />
      </Card>
    </div>
  )
}