import { PrismaClient } from "@prisma/client"

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

function makeClient() {
  const url = process.env.DATABASE_URL || ""
  // Đảm bảo có pgbouncer=true để tránh prepared statement conflict trên Supabase pooler
  const finalUrl = url.includes("pgbouncer=true")
    ? url
    : url + (url.includes("?") ? "&" : "?") + "pgbouncer=true&connection_limit=5"

  return new PrismaClient({
    datasources: {
      db: { url: finalUrl },
    },
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  })
}

export const db = globalForPrisma.prisma ?? makeClient()

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = db
}