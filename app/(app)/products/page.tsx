import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatVND } from "@/lib/utils";
import { Plus, Search, Package } from "lucide-react";
import Link from "next/link";

/**
 * Trang Hàng hoá - danh sách sản phẩm (model)
 * Server component - fetch trực tiếp từ Prisma (không cần API route riêng)
 */

// DEMO data - production sẽ dùng: const products = await db.product.findMany({...})
const DEMO_PRODUCTS = [
  { id: "p1", sku: "IP15PM-256-TITAN", name: "iPhone 15 Pro Max 256GB Titan Tự Nhiên", salePrice: 32990000, stockCount: 8, category: "iPhone" },
  { id: "p2", sku: "IP15-128-BLACK", name: "iPhone 15 128GB Đen", salePrice: 22990000, stockCount: 12, category: "iPhone" },
  { id: "p3", sku: "SS-S24-256", name: "Samsung Galaxy S24 256GB", salePrice: 20990000, stockCount: 5, category: "Samsung" },
  { id: "p4", sku: "SS-A55-128", name: "Samsung Galaxy A55 128GB", salePrice: 9490000, stockCount: 15, category: "Samsung" },
  { id: "p5", sku: "AIRPODS-PRO2", name: "AirPods Pro 2 (USB-C)", salePrice: 5990000, stockCount: 20, category: "Phụ kiện" },
];

export default function ProductsPage() {
  return (
    <div className="p-6">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Hàng hoá</h1>
          <p className="text-sm text-muted-foreground">
            Quản lý model sản phẩm và IMEI từng máy
          </p>
        </div>
        <Button asChild>
          <Link href="/products/new">
            <Plus className="mr-1 h-4 w-4" /> Thêm sản phẩm
          </Link>
        </Button>
      </div>

      {/* Search bar */}
      <div className="mb-4 flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Tìm theo tên, SKU, IMEI…" className="pl-10" />
        </div>
      </div>

      {/* Bảng sản phẩm */}
      <Card className="overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-secondary/50 text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">SKU</th>
              <th className="px-4 py-3 font-medium">Tên sản phẩm</th>
              <th className="px-4 py-3 font-medium">Nhóm</th>
              <th className="px-4 py-3 font-medium text-right">Giá bán</th>
              <th className="px-4 py-3 font-medium text-right">Tồn kho</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {DEMO_PRODUCTS.map((p, i) => (
              <tr
                key={p.id}
                className={`border-t transition-colors hover:bg-secondary/30 ${
                  i % 2 === 0 ? "bg-background" : "bg-secondary/10"
                }`}
              >
                <td className="px-4 py-3 font-mono text-xs">{p.sku}</td>
                <td className="px-4 py-3 font-medium">
                  <div className="flex items-center gap-2">
                    <Package className="h-4 w-4 text-muted-foreground" />
                    {p.name}
                  </div>
                </td>
                <td className="px-4 py-3 text-muted-foreground">{p.category}</td>
                <td className="px-4 py-3 text-right font-bold text-primary tabular">
                  {formatVND(p.salePrice)}
                </td>
                <td className="px-4 py-3 text-right tabular">
                  <span
                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${
                      p.stockCount > 10
                        ? "bg-success/10 text-success"
                        : p.stockCount > 3
                        ? "bg-primary/10 text-primary"
                        : "bg-destructive/10 text-destructive"
                    }`}
                  >
                    {p.stockCount}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <Button asChild size="sm" variant="ghost">
                    <Link href={`/products/${p.id}`}>Chi tiết</Link>
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

