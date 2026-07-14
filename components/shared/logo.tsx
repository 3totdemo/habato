import Image from "next/image"
import { cn } from "@/lib/utils"

/**
 * LOGO DÙNG CHUNG — Habato
 *
 * Dùng ở: sidebar · trang đăng nhập · trang tra cứu IMEI · trang kết quả
 * Sau này đổi logo → chỉ thay file public/logo.png, KHÔNG phải sửa code ở 4 nơi.
 *
 * ⚠️ Logo đã là hình TRÒN ĐỎ có sẵn → KHÔNG thêm bg-primary, rounded-md, border.
 *
 * Cách dùng:
 *   <Logo />                        → chỉ logo, 32px
 *   <Logo size={40} />              → logo 40px
 *   <Logo withText />               → logo + chữ "Habato", 32px
 *   <Logo withText size={40} />     → logo + chữ "Habato", 40px
 *   <Logo className="..." />        → chỉ logo, 32px, thêm class tuỳ ý
 *   <Logo withText size={40} />     → cả hai, to hơn
 */

export function Logo({
  size = 32,
  withText = false,
  className,
  textClassName,
}: {
  size?: number
  withText?: boolean
  className?: string
  textClassName?: string
}) {
  return (
    <span className={cn("flex items-center gap-2", className)}>
      <Image
        src="/logo.png"
        alt="Habato"
        width={size}
        height={size}
        style={{ width: size, height: size }}
        className="shrink-0 object-contain"
        priority
      />
      {withText && (
        <span className={cn("font-bold leading-none", textClassName)}>
          Habato
        </span>
      )}
    </span>
  )
}