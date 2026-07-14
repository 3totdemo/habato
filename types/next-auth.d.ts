import type { Role } from "@prisma/client"
import type { DefaultSession } from "next-auth"

/**
 * Mở rộng kiểu TypeScript cho session — thêm id và role từ bảng users
 * Đồng bộ với auth.ts: id và role luôn được set trong jwt() + session()
 */
declare module "next-auth" {
  interface User {
    role: Role
  }

  interface Session {
    user: {
      id: string
      role: Role
    } & DefaultSession["user"]
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string
    role: Role
  }
}