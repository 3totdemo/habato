import Link from "next/link"
import { auth } from "@/auth"
import { redirect, notFound } from "next/navigation"
import { db } from "@/lib/db"
import { getBranchesList } from "@/actions/user"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { UserForm } from "../user-form"
import { ArrowLeft, UserCog } from "lucide-react"

export const dynamic = "force-dynamic"

export default async function EditUserPage({
  params,
}: {
  params: { id: string }
}) {
  const session = await auth()
  const currentRole = (session?.user as any)?.role

  if (currentRole !== "OWNER" && currentRole !== "ADMIN") {
    redirect("/settings")
  }

  const user = await db.user.findUnique({
    where: { id: params.id },
    include: { branches: { select: { branchId: true } } },
  })
  if (!user) notFound()

  // ADMIN không được sửa OWNER
  if (currentRole === "ADMIN" && user.role === "OWNER") {
    redirect("/settings/users")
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
            <UserCog className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Sửa nhân viên</h1>
            <p className="text-sm text-muted-foreground">{user.email}</p>
          </div>
        </div>
      </div>

      <Card className="p-4 md:p-6">
        <UserForm
          branches={branches}
          currentUserRole={currentRole}
          editUser={{
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role as string,
            branchIds: user.branches.map((b) => b.branchId),
          }}
        />
      </Card>
    </div>
  )
}