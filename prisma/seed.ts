import { PrismaClient } from "@prisma/client"
import bcrypt from "bcryptjs"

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

  // ===== 2 CHI NHÁNH =====
  const shop1 = await prisma.branch.upsert({
    where: { id: "shop1" },
    update: {
      name: "Shop 1 · 41 Quang Trung",
      address: "41 Quang Trung",
      phone: "0828 17 17 17",
    },
    create: {
      id: "shop1",
      name: "Shop 1 · 41 Quang Trung",
      address: "41 Quang Trung",
      phone: "0828 17 17 17",
    },
  })

  const shop2 = await prisma.branch.upsert({
    where: { id: "shop2" },
    update: {
      name: "Shop 2 · 145 Quang Trung",
      address: "145 Quang Trung",
      phone: "0828 17 17 17",
    },
    create: {
      id: "shop2",
      name: "Shop 2 · 145 Quang Trung",
      address: "145 Quang Trung",
      phone: "0828 17 17 17",
    },
  })
  console.log("✓ 2 chi nhánh:", shop1.name, "|", shop2.name)

  // ===== TÀI KHOẢN (7 vai trò) =====
  // Danh sách user mẫu: mỗi vai 1 tài khoản để test phân quyền
  const userSeed = [
    { email: "owner@3totmobile.vn", pass: "owner123", name: "Nguyễn Thanh Hải", role: "OWNER" as const },
    { email: "admin@3totmobile.vn", pass: "admin123", name: "Quản trị tổng", role: "ADMIN" as const },
    { email: "manager@3totmobile.vn", pass: "manager123", name: "Quản lý Chi nhánh", role: "MANAGER" as const },
    { email: "cashier@3totmobile.vn", pass: "cashier123", name: "Nhân viên Bán hàng", role: "SALES" as const },
    { email: "cskh@3totmobile.vn", pass: "cskh123", name: "Nhân viên CSKH", role: "CSKH" as const },
    { email: "ketoan@3totmobile.vn", pass: "ketoan123", name: "Nhân viên Kế toán", role: "ACCOUNTING" as const },
    { email: "kho@3totmobile.vn", pass: "kho123", name: "Nhân viên Kho", role: "WAREHOUSE" as const },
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

  // ===== USER_BRANCH (phân quyền chi nhánh) =====
  // OWNER + ADMIN: cả 2 chi nhánh. Còn lại: mặc định shop1.
  for (const u of createdUsers) {
    const branchIds =
      u.role === "OWNER" || u.role === "ADMIN"
        ? [shop1.id, shop2.id]
        : [shop1.id]
    for (const bId of branchIds) {
      await prisma.userBranch.upsert({
        where: { userId_branchId: { userId: u.id, branchId: bId } },
        update: {},
        create: { userId: u.id, branchId: bId },
      })
    }
  }
  console.log("✓ Phân quyền chi nhánh")

  // ===== CATEGORY (8 nhóm sản phẩm) =====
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

  // ===== 2 PRODUCT MẪU =====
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

  // ===== 5 IMEI MẪU (Luhn hợp lệ, tự sinh) =====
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
        branchId: shop1.id,
        costPrice: u.cost,
        qualityGrade: "A",
        status: "IN_STOCK",
      },
    })
    createdImeis.push(imei)
  }
  console.log("✓ 5 IMEI mẫu:", createdImeis.join(", "))

  // ===== 1 KHÁCH MẪU =====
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
  console.log("   TÀI KHOẢN TEST (email / mật khẩu / vai):")
  console.log("   owner@3totmobile.vn   / owner123   / OWNER")
  console.log("   admin@3totmobile.vn   / admin123   / ADMIN")
  console.log("   manager@3totmobile.vn / manager123 / MANAGER")
  console.log("   cashier@3totmobile.vn / cashier123 / SALES")
  console.log("   cskh@3totmobile.vn    / cskh123    / CSKH")
  console.log("   ketoan@3totmobile.vn  / ketoan123  / ACCOUNTING")
  console.log("   kho@3totmobile.vn     / kho123     / WAREHOUSE")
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