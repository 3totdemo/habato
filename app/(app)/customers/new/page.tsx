import Link from "next/link"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { ArrowLeft, Users } from "lucide-react"
import { NewCustomerForm } from "./new-customer-form"

export default function NewCustomerPage() {
  return (
    <div className="p-6 max-w-2xl mx-auto">
      <div className="mb-6 flex items-center gap-3">
        <Button asChild variant="ghost" size="icon">
          <Link href="/customers">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div className="flex items-center gap-3 flex-1">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
            <Users className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Thêm khách hàng mới</h1>
            <p className="text-sm text-muted-foreground">
              Nhập đầy đủ thông tin để chăm sóc khách tốt hơn
            </p>
          </div>
        </div>
      </div>

      <Card className="p-4 md:p-6">
        <NewCustomerForm />
      </Card>
    </div>
  )
}