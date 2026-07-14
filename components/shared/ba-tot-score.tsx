import { cn } from "@/lib/utils";
import { Award, TrendingDown, ShieldCheck } from "lucide-react";

/**
 * BA TỐT SCORE — Badge độc quyền của 3 Tốt Mobile
 * Điểm khác biệt hoá #1 — hiển thị ở mọi màn hình có sản phẩm
 *
 * 🔄 CẬP NHẬT 12/07/2026 — bỏ phân hạng A/B/C
 *    Trụ "Chất lượng" nay hiển thị NGUYÊN CÂU TÌNH TRẠNG do người nhập gõ
 *    (ProductUnit.condition — chữ tự do, VD: "Máy đẹp 99%, zin all, còn BH 3 tháng").
 *    Máy CŨ trong DB chưa có condition → tự động lùi về nhãn A/B/C như trước.
 *
 * Props:
 *  - condition: tình trạng chữ tự do (ưu tiên số 1)
 *  - qualityGrade: A/B/C — chỉ dùng LÀM DỰ PHÒNG cho máy cũ
 *  - priceDiff: % chênh lệch so với giá thị trường (âm = rẻ hơn)
 *  - warrantyMonths: tổng tháng bảo hành (chính hãng + shop)
 */
export interface BaTotScoreProps {
  condition?: string | null;
  qualityGrade?: string | null; // ⚠️ nới lỏng: KHÔNG còn ép "A" | "B" | "C"
  priceDiff?: number | null; // âm nghĩa là rẻ hơn thị trường
  warrantyMonths: number;
  compact?: boolean;
  className?: string;
}

/** Nhãn dự phòng cho máy cũ (nhập trước 12/07/2026) */
const gradeLabel: Record<
  string,
  { text: string; color: string }
> = {
  A: { text: "Nguyên seal", color: "bg-success/10 text-success border-success/30" },
  B: { text: "Like new", color: "bg-primary/10 text-primary border-primary/30" },
  C: { text: "Đã sử dụng", color: "bg-muted text-muted-foreground border-border" },
};

/** Không bao giờ trả undefined — đây là chỗ từng làm crash POS */
const FALLBACK = {
  text: "Chưa ghi tình trạng",
  color: "bg-muted text-muted-foreground border-border",
};

export function BaTotScore({
  condition,
  qualityGrade,
  priceDiff,
  warrantyMonths,
  compact = false,
  className,
}: BaTotScoreProps) {
  const text = condition?.trim();

  // Ưu tiên: chữ tự do → nhãn A/B/C cũ → "Chưa ghi tình trạng"
  const q = text
    ? {
        text,
        color: "bg-success/10 text-success border-success/30",
      }
    : (qualityGrade && gradeLabel[qualityGrade]) || FALLBACK;

  return (
    <div
      className={cn(
        "grid gap-2",
        compact ? "grid-cols-3 text-xs" : "grid-cols-1 sm:grid-cols-3 text-sm",
        className
      )}
      role="group"
      aria-label="3 Tốt Score - cam kết chất lượng, giá và hậu mãi"
    >
      {/* Cam kết 1: Chất lượng — nguyên câu người nhập gõ */}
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

      {/* Cam kết 2: Giá */}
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