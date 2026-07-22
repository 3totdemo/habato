import { cn } from "@/lib/utils";
import { Award, TrendingDown, ShieldCheck } from "lucide-react";
import { SHOP } from "@/lib/shop-config"

/**
 * SCORE BADGE — cam kết chất lượng của shop
 * Điểm khác biệt hoá #1 — hiển thị ở mọi màn hình có sản phẩm
 *
 * ⚠️ TÊN GÂY HIỂU NHẦM: đây KHÔNG phải điểm số, không có công thức tính.
 *    Nó chỉ là 3 Ô HIỂN THỊ ứng với 3 cam kết trong slogan của shop:
 *      Chất lượng tốt · Giá tốt · Hậu mãi tốt
 *
 * 🔄 CẬP NHẬT 14/07/2026 — GỠ BỎ HOÀN TOÀN phân hạng A/B/C
 *    Trước đây: condition rỗng → lùi về nhãn A/B/C ("Nguyên seal"/"Like new").
 *    Giờ form nhập hàng có 6 NÚT CHỌN NHANH và điền sẵn mặc định
 *    → condition LUÔN có giá trị → lớp dự phòng A/B/C thành thừa.
 *
 *    Bỏ luôn prop `qualityGrade`. File nào còn truyền prop đó vào sẽ ĐỎ khi
 *    build — đó là cố ý: build sẽ chỉ đúng chỗ cần dọn, khỏi phải mò.
 *
 * Props:
 *  - condition: tình trạng chữ tự do — VD "Zin All · HT 98-99%"
 *  - priceDiff: % chênh so với giá thị trường (âm = rẻ hơn)
 *  - warrantyMonths: tổng tháng bảo hành
 */
export interface BaTotScoreProps {
  condition?: string | null;
  priceDiff?: number | null; // âm nghĩa là rẻ hơn thị trường
  warrantyMonths: number;
  compact?: boolean;
  className?: string;
}

/** Không bao giờ trả undefined — đây là chỗ từng làm crash POS */
const FALLBACK = {
  text: "Chưa ghi tình trạng",
  color: "bg-muted text-muted-foreground border-border",
};

export function BaTotScore({
  condition,
  priceDiff,
  warrantyMonths,
  compact = false,
  className,
}: BaTotScoreProps) {
  const text = condition?.trim();

  // Chỉ còn 2 nhánh: có chữ → hiện chữ · rỗng → "Chưa ghi tình trạng"
  // (Máy nào rơi vào FALLBACK là máy nhập trước 14/07/2026 — vào sửa tay.)
  const q = text
    ? { text, color: "bg-success/10 text-success border-success/30" }
    : FALLBACK;

  return (
    <div
      className={cn(
        "grid gap-2",
        compact ? "grid-cols-3 text-xs" : "grid-cols-1 sm:grid-cols-3 text-sm",
        className
      )}
      role="group"
      aria-label={`${SHOP.shortName} Score - cam kết chất lượng, giá và hậu mãi`}
    >
      {/* Cam kết 1: Chất lượng — nguyên câu người nhập chọn/gõ */}
      <div
        className={cn(
          "flex items-center gap-2 rounded-md border px-3 py-2",
          q.color
        )}
        title={q.text}
      >
        <Award className="h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="flex min-w-0 flex-col leading-tight">
          <span className="text-[10px] uppercase tracking-wide opacity-70">
            Chất lượng
          </span>
          {/* compact (giỏ POS): 1 dòng, cắt bớt — di chuột xem đủ.
              Không compact (trang sản phẩm): xuống dòng, hiện trọn câu. */}
          <span
            className={cn(
              "font-semibold",
              compact ? "truncate" : "whitespace-normal break-words"
            )}
          >
            {q.text}
          </span>
        </div>
      </div>

      {/* Cam kết 2: Giá
          ⚠️ "Rẻ hơn X%" là LỜI HỨA VỚI KHÁCH, tính từ marketPrice do nhân viên
             tự nhập. Nhập sai giá thị trường = shop nói dối khách mà không biết. */}
      <div className="flex items-center gap-2 rounded-md border border-accent/30 bg-accent/10 px-3 py-2 text-accent">
        <TrendingDown className="h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="flex flex-col leading-tight">
          <span className="text-[10px] uppercase tracking-wide opacity-70">
            Giá
          </span>
          <span className="font-semibold tabular">
            {priceDiff && priceDiff < 0
              ? `Rẻ hơn ${Math.abs(priceDiff)}%`
              : "Giá tốt"}
          </span>
        </div>
      </div>

      {/* Cam kết 3: Hậu mãi */}
      <div className="flex items-center gap-2 rounded-md border border-primary/30 bg-primary/10 px-3 py-2 text-primary">
        <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="flex flex-col leading-tight">
          <span className="text-[10px] uppercase tracking-wide opacity-70">
            Hậu mãi
          </span>
          <span className="font-semibold tabular">{warrantyMonths} tháng</span>
        </div>
      </div>
    </div>
  );
}