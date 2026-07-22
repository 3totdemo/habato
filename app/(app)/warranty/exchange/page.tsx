import { redirect } from "next/navigation"
import { getCurrentBranch } from "@/actions/branch"
import { getStockParts } from "@/actions/warranty-parts"
import ExchangeClient from "./exchange-client"

export const dynamic = "force-dynamic"

export default async function AccessoryExchangePage() {
  const branch = await getCurrentBranch()
  if (!branch) redirect("/warranty")
  const stockParts = await getStockParts(branch.id)
  return (
    <ExchangeClient
      branchId={branch.id}
      branchName={branch.name}
      stockParts={stockParts}
    />
  )
}