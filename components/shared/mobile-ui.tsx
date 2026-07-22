"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import { cn } from "@/lib/utils"
import { X, SlidersHorizontal, Plus } from "lucide-react"

/**
 * ============================================================================
 * BỘ KHUNG GIAO DIỆN ĐIỆN THOẠI — dùng chung cho mọi trang danh sách
 * ----------------------------------------------------------------------------
 * Trước đây mỗi trang tự xoay xở: bảng 10-19 cột nhét vào màn 375px, cuộn
 * ngang mỏi tay, nút bấm cao 26px bấm 3 lần mới trúng.
 *
 * 4 khối trong file này là chuẩn chung để mọi trang giống nhau:
 *   <MobileList>    Thay bảng bằng thẻ xếp dọc — KHÔNG cuộn ngang bao giờ
 *   <MobileCard>    1 bản ghi = 1 thẻ, bấm cả thẻ để mở chi tiết
 *   <FilterSheet>   Bộ lọc trượt từ đáy lên, đúng thói quen điện thoại
 *   <Fab>           Nút hành động chính nổi góc dưới phải — tầm với ngón cái
 *
 * 3 NGUYÊN TẮC BẮT BUỘC:
 *   1. Vùng bấm tối thiểu 44px (chuẩn Apple HIG & Google Material)
 *   2. Không bao giờ cuộn ngang trên điện thoại
 *   3. Chừa lề an toàn cho iPhone tai thỏ (env(safe-area-inset-bottom))
 *
 * Mọi khối đều tự ẩn từ md trở lên — máy tính giữ nguyên giao diện bảng cũ.
 * ============================================================================
 */

/* ══════════════════════════════════════════════════════════════════════════
 * 1. DANH SÁCH THẺ — chỉ hiện trên điện thoại
 * ══════════════════════════════════════════════════════════════════════════ */
export function MobileList({
  children,
  empty,
}: {
  children: React.ReactNode
  empty?: React.ReactNode
}) {
  const has = Array.isArray(children) ? children.length > 0 : !!children
  return (
    <div className="space-y-2 md:hidden">
      {has ? children : empty}
    </div>
  )
}

/* ══════════════════════════════════════════════════════════════════════════
 * 2. THẺ — 1 bản ghi
 *    title    : dòng to nhất, đọc lướt là nhận ra
 *    subtitle : mã / IMEI — chữ nhỏ, phông đều
 *    badges   : các nhãn màu (trạng thái, phân loại...)
 *    right    : con số quan trọng bên phải (tiền, tồn...)
 *    meta     : dòng cuối chữ nhạt (ngày giờ, nhân viên...)
 * ══════════════════════════════════════════════════════════════════════════ */
export function MobileCard({
  href,
  title,
  subtitle,
  badges,
  right,
  meta,
  children,
  accent,
}: {
  href?: string
  title: React.ReactNode
  subtitle?: React.ReactNode
  badges?: React.ReactNode
  right?: React.ReactNode
  meta?: React.ReactNode
  children?: React.ReactNode
  /** Vạch màu bên trái — dùng để phân nhóm nhanh bằng mắt */
  accent?: string
}) {
  const body = (
    <div
      className={cn(
        "rounded-xl border bg-card p-3 transition active:scale-[0.99]",
        accent && "border-l-4",
        accent
      )}
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold leading-tight">{title}</p>
          {subtitle && (
            <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
              {subtitle}
            </p>
          )}
          {badges && (
            <div className="mt-1.5 flex flex-wrap gap-1">{badges}</div>
          )}
        </div>
        {right && <div className="shrink-0 text-right">{right}</div>}
      </div>

      {children && <div className="mt-2">{children}</div>}

      {meta && (
        <p className="mt-2 border-t pt-2 text-[11px] text-muted-foreground">
          {meta}
        </p>
      )}
    </div>
  )

  // Bấm CẢ THẺ để mở chi tiết — không bắt người dùng nhắm vào chữ "Chi tiết"
  return href ? (
    <Link href={href} className="block">
      {body}
    </Link>
  ) : (
    body
  )
}

/* ══════════════════════════════════════════════════════════════════════════
 * 3. BỘ LỌC TRƯỢT TỪ ĐÁY LÊN
 *    Trên điện thoại, bộ lọc nằm giữa trang là phản trực giác — mọi app
 *    chuyên nghiệp đều cho nó trượt từ dưới lên, vì đó là nơi ngón cái ở.
 * ══════════════════════════════════════════════════════════════════════════ */
export function FilterSheet({
  activeCount = 0,
  children,
  onClear,
}: {
  activeCount?: number
  children: React.ReactNode
  /** Đường dẫn xoá sạch bộ lọc */
  onClear?: string
}) {
  const [open, setOpen] = useState(false)

  // Mở tấm lọc thì khoá cuộn nền — tránh cuộn nhầm trang phía sau
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.body.style.overflow = prev
    }
  }, [open])

  return (
    <div className="md:hidden">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-11 w-full items-center gap-2 rounded-xl border bg-card px-3 text-sm font-medium active:bg-secondary"
      >
        <SlidersHorizontal className="h-4 w-4 shrink-0 text-muted-foreground" />
        Bộ lọc
        {activeCount > 0 && (
          <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-primary-foreground">
            {activeCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-50 bg-black/40"
            onClick={() => setOpen(false)}
          />
          <div
            className="fixed inset-x-0 bottom-0 z-50 max-h-[85vh] overflow-y-auto rounded-t-2xl bg-background shadow-2xl"
            style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
          >
            {/* Thanh kéo — dấu hiệu quen thuộc rằng tấm này kéo xuống được */}
            <div className="sticky top-0 z-10 bg-background pt-2">
              <div className="mx-auto h-1 w-10 rounded-full bg-muted-foreground/30" />
              <div className="flex items-center justify-between px-4 py-2">
                <p className="font-semibold">Bộ lọc</p>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="grid h-9 w-9 place-items-center rounded-full active:bg-secondary"
                  aria-label="Đóng"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="space-y-4 px-4 pb-4">{children}</div>

            {(onClear || true) && (
              <div className="sticky bottom-0 flex gap-2 border-t bg-background px-4 py-3">
                {onClear && activeCount > 0 && (
                  <Link
                    href={onClear}
                    onClick={() => setOpen(false)}
                    className="grid h-11 flex-1 place-items-center rounded-xl border font-medium active:bg-secondary"
                  >
                    Xoá lọc
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="h-11 flex-1 rounded-xl bg-primary font-semibold text-primary-foreground active:opacity-90"
                >
                  Xem kết quả
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}

/** Một nhóm lựa chọn trong tấm lọc — nhãn trên, các chip dưới */
export function SheetGroup({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div>
      <p className="mb-1.5 text-xs font-semibold uppercase text-muted-foreground">
        {label}
      </p>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  )
}

/** Chip trong tấm lọc — cao 36px, đủ to để bấm trúng */
export function SheetChip({
  href,
  on,
  cls,
  children,
}: {
  href: string
  on: boolean
  cls?: string
  children: React.ReactNode
}) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex h-9 items-center whitespace-nowrap rounded-full border px-3 text-xs font-bold",
        on
          ? cls
            ? `${cls} ring-2 ring-primary/50`
            : "border-primary bg-primary text-primary-foreground"
          : cls
          ? `${cls} opacity-60`
          : "border-gray-300"
      )}
    >
      {children}
    </Link>
  )
}

/* ══════════════════════════════════════════════════════════════════════════
 * 4. NÚT NỔI — hành động chính, luôn trong tầm ngón cái
 *    Chừa lề an toàn cho iPhone có thanh gạt dưới màn hình.
 * ══════════════════════════════════════════════════════════════════════════ */
export function Fab({
  href,
  label,
  icon,
}: {
  href: string
  label: string
  icon?: React.ReactNode
}) {
  return (
    <Link
      href={href}
      className="fixed right-4 z-40 inline-flex h-14 items-center gap-2 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground shadow-lg active:scale-95 md:hidden"
      style={{ bottom: "max(1rem, env(safe-area-inset-bottom))" }}
    >
      {icon ?? <Plus className="h-5 w-5" />}
      {label}
    </Link>
  )
}
