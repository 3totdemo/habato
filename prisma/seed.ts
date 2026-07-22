import { PrismaClient } from "@prisma/client"
import bcrypt from "bcryptjs"
import { SHOP, SEED_BRANCHES } from "../lib/shop-config"

const prisma = new PrismaClient()

// Helper: tính check digit Luhn cho 14 số đầu → trả về IMEI 15 số hợp lệ
function makeImei(prefix14: string): string {
  const d = prefix14.padStart(14, "0").slice(0, 14)
  let sum = 0
  for (let i = 0; i < 14; i++) {
    let n = parseInt(d[i])
    if (i % 2 === 1) {
      n *= 2
      if (n > 9) n -= 9
    }
    sum += n
  }
  const check = (10 - (sum % 10)) % 10
  return d + check.toString()
}

async function main() {
  console.log("🌱 Seeding database...")

  // ═══════════════════════════════════════════════════════════════════
  //  CHI NHÁNH — tạo theo ĐÚNG số lượng khai trong lib/shop-config.ts
  //
  //  Vì sao dùng vòng lặp thay vì viết cứng shop1/shop2:
  //  shop 1 chi nhánh hay 5 chi nhánh đều chạy được, không phải sửa
  //  file này nữa. Thêm/bớt chi nhánh = sửa SEED_BRANCHES là xong.
  // ═══════════════════════════════════════════════════════════════════
  const branches: { id: string; name: string }[] = []
  for (const b of SEED_BRANCHES) {
    const data = {
      name: b.name,
      address: b.address,
      // Chi nhánh không có số riêng thì dùng hotline chung của shop
      phone: b.phone || SHOP.hotline,
    }
    const branch = await prisma.branch.upsert({
      where: { id: b.id },
      update: data,
      create: { id: b.id, ...data },
    })
    branches.push({ id: branch.id, name: branch.name })
  }

  /** Chi nhánh chính — nơi để hàng mẫu và là chi nhánh mặc định của nhân viên */
  const mainBranch = branches[0]
  if (!mainBranch) {
    throw new Error(
      "SEED_BRANCHES đang rỗng — khai ít nhất 1 chi nhánh trong lib/shop-config.ts"
    )
  }
  console.log(`✓ ${branches.length} chi nhánh:`, branches.map((b) => b.name).join(" | "))

  // ═══════════════════════════════════════════════════════════════════
  //  TÀI KHOẢN — mỗi vai 1 tài khoản để test phân quyền
  // ═══════════════════════════════════════════════════════════════════
  const userSeed = [
    { email: "owner@habato.vn",   pass: "AEwoecd@5484", name: "Nguyễn Thanh Hải",   role: "OWNER" as const },
    { email: "admin@habato.vn",   pass: "ZTbgscu@3486", name: "Quản trị tổng",      role: "ADMIN" as const },
    { email: "manager@habato.vn", pass: "VCynrwp@0611", name: "Quản lý Chi nhánh",  role: "MANAGER" as const },
    { email: "cashier@habato.vn", pass: "EBfdgfe@1941", name: "Nhân viên Bán hàng", role: "SALES" as const },
    { email: "cskh@habato.vn",    pass: "DUmjzwb@8774", name: "Nhân viên CSKH",     role: "CSKH" as const },
    { email: "ketoan@habato.vn",  pass: "HYtikww@1588", name: "Nhân viên Kế toán",  role: "ACCOUNTING" as const },
    { email: "kho@habato.vn",     pass: "GFzacqo@8933", name: "Nhân viên Kho",      role: "WAREHOUSE" as const },
  ]

  const createdUsers: { id: string; email: string; role: string }[] = []
  for (const u of userSeed) {
    const hash = await bcrypt.hash(u.pass, 10)
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: { passwordHash: hash, role: u.role, name: u.name },
      create: {
        email: u.email,
        name: u.name,
        passwordHash: hash,
        role: u.role,
        active: true,
      },
    })
    createdUsers.push({ id: user.id, email: user.email, role: u.role })
  }
  console.log(`✓ ${createdUsers.length} tài khoản (7 vai trò)`)

  // ═══════════════════════════════════════════════════════════════════
  //  PHÂN QUYỀN CHI NHÁNH
  //  OWNER + ADMIN: TẤT CẢ chi nhánh · còn lại: chi nhánh chính
  // ═══════════════════════════════════════════════════════════════════
  for (const u of createdUsers) {
    const branchIds =
      u.role === "OWNER" || u.role === "ADMIN"
        ? branches.map((b) => b.id)
        : [mainBranch.id]
    for (const bId of branchIds) {
      await prisma.userBranch.upsert({
        where: { userId_branchId: { userId: u.id, branchId: bId } },
        update: {},
        create: { userId: u.id, branchId: bId },
      })
    }
  }
  console.log("✓ Phân quyền chi nhánh")

  // ═══════════════════════════════════════════════════════════════════
  //  NHÓM SẢN PHẨM
  // ═══════════════════════════════════════════════════════════════════
  const categoryNames = [
    "Điện thoại",
    "iPad",
    "Macbook",
    "Apple Watch",
    "Phụ kiện",
    "Quà tặng",
    "Sửa chữa",
    "iPhone",
  ]
  for (const name of categoryNames) {
    const existed = await prisma.category.findFirst({ where: { name } })
    if (!existed) {
      await prisma.category.create({ data: { name } })
    }
  }
  // Lấy lại "iPhone" để seed 2 sản phẩm mẫu bên dưới
  const cat = await prisma.category.findFirst({ where: { name: "iPhone" } })
  if (!cat) throw new Error("Không tạo được category iPhone")
  console.log("✓ 8 nhóm sản phẩm")

  // ═══════════════════════════════════════════════════════════════════
  //  SẢN PHẨM MẪU
  // ═══════════════════════════════════════════════════════════════════
  const p1 = await prisma.product.upsert({
    where: { sku: "IP15-128-BLK" },
    update: {},
    create: {
      sku: "IP15-128-BLK",
      name: "iPhone 15 128GB Đen",
      categoryId: cat.id,
      hasImei: true,
      salePrice: 22990000,
      marketPrice: 24990000,
      active: true,
    },
  })

  const p2 = await prisma.product.upsert({
    where: { sku: "IP15PM-256-TIT" },
    update: {},
    create: {
      sku: "IP15PM-256-TIT",
      name: "iPhone 15 Pro Max 256GB Titan",
      categoryId: cat.id,
      hasImei: true,
      salePrice: 33990000,
      marketPrice: 36990000,
      active: true,
    },
  })
  console.log("✓ 2 product:", p1.name, "|", p2.name)

  // ═══════════════════════════════════════════════════════════════════
  //  IMEI MẪU (Luhn hợp lệ, tự sinh) — nằm ở chi nhánh chính
  // ═══════════════════════════════════════════════════════════════════
  const units = [
    { prefix: "35456911012345", productId: p1.id, cost: 18500000 },
    { prefix: "35456911012346", productId: p1.id, cost: 18300000 },
    { prefix: "35456911012347", productId: p1.id, cost: 18400000 },
    { prefix: "35391911012345", productId: p2.id, cost: 28500000 },
    { prefix: "35391911012346", productId: p2.id, cost: 28700000 },
  ]

  const createdImeis: string[] = []
  for (const u of units) {
    const imei = makeImei(u.prefix)
    await prisma.productUnit.upsert({
      where: { imei },
      update: {},
      create: {
        imei,
        productId: u.productId,
        branchId: mainBranch.id,
        costPrice: u.cost,
        status: "IN_STOCK",
      },
    })
    createdImeis.push(imei)
  }
  console.log("✓ 5 IMEI mẫu:", createdImeis.join(", "))

  // ═══════════════════════════════════════════════════════════════════
  //  KHÁCH MẪU
  // ═══════════════════════════════════════════════════════════════════
  await prisma.customer.upsert({
    where: { phone: "0987654321" },
    update: {},
    create: {
      phone: "0987654321",
      name: "Nguyễn Văn A",
      email: "vana@example.com",
      address: "Hà Nội",
    },
  })
  console.log("✓ Khách mẫu: 0987654321")

  console.log("🎉 Seed hoàn tất!")
  console.log("   ─────────────────────────────────────")
  console.log("   TÀI KHOẢN (email / mật khẩu / vai):")
  userSeed.forEach((u) =>
    console.log(`   ${u.email.padEnd(22)} / ${u.pass.padEnd(12)} / ${u.role}`)
  )
  console.log("   ─────────────────────────────────────")
  console.log("   IMEI test đầu tiên:", createdImeis[0])
}

main()
  .catch((e) => {
    console.error("❌ Seed lỗi:", e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })