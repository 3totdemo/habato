"use client"
// components/shared/searchable-select.tsx  (FILE MỚI)
// ─────────────────────────────────────────────────────────────
// Ô chọn có TÌM KIẾM (gõ để lọc tức thì) thay cho <select> thường.
// - Lọc theo tên/mã, BỎ DẤU tiếng Việt (gõ "sieu luot" ra "Siêu lướt").
// - Bàn phím: ↑ ↓ di chuyển, Enter chọn, Esc đóng.
// - Không gọi server — lọc trên danh sách đã có sẵn → tức thì.
import { useEffect, useMemo, useRef, useState } from "react"
import { ChevronsUpDown, Check, Search } from "lucide-react"

export type SearchOption = { value: string; label: string; sub?: string }

type Props = {
  options: SearchOption[]
  value: string
  onChange: (value: string) => void
  placeholder?: string
  emptyOption?: { value: string; label: string } // VD: { value: "", label: "— Hàng lẻ —" }
  disabled?: boolean
}

/** Bỏ dấu tiếng Việt + chữ thường để so khớp thoải mái */
function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
}

/** Bỏ mọi thứ không phải chữ/số — để "14pro" khớp được "14 Pro" */
function compact(s: string): string {
  return fold(s).replace(/[^a-z0-9]/g, "")
}

/**
 * 🔄 NÂNG CẤP 20/07/2026 — TÌM KIẾM RỜI TỪ
 *
 * Bản cũ dùng `.includes(query)` — khớp cả chuỗi LIỀN MỘT MẠCH. Nghĩa là
 * nhân viên phải gõ đúng thứ tự từng ký tự:
 *     "14 pro max"  → ra iPhone 14 Pro Max   ✅
 *     "max 14 pro"  → KHÔNG ra gì            ❌
 *     "iphone max"  → KHÔNG ra gì            ❌
 *     "14pro"       → KHÔNG ra gì            ❌
 *
 * Màn Bán hàng đã tìm rời từ từ lâu, riêng Nhập hàng / Chuyển kho / Đổi BH
 * vẫn bắt gõ chính xác — nên nhân viên thấy hai màn hành xử khác nhau.
 *
 * Bản này: TÁCH TỪ, mọi từ đều phải khớp, KHÔNG cần đúng thứ tự. Thêm một
 * đường dự phòng so chuỗi đã nén (bỏ dấu cách) để bắt được "14pro", "s24ultra".
 */
function match(haystack: string, words: string[], compactQ: string): boolean {
  const h = fold(haystack)
  if (words.every((w) => h.includes(w))) return true
  // Dự phòng: gõ dính liền không dấu cách
  return compactQ.length >= 3 && compact(haystack).includes(compactQ)
}

/** Điểm ưu tiên — khớp từ ĐẦU nhãn thì đẩy lên trên */
function score(label: string, words: string[]): number {
  const h = fold(label)
  let s = 0
  for (const w of words) {
    const i = h.indexOf(w)
    if (i === 0) s += 3 // đúng đầu tên
    else if (h.includes(` ${w}`)) s += 2 // đầu một từ
    else if (i > 0) s += 1
  }
  return s
}

export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = "Gõ để tìm...",
  emptyOption,
  disabled,
}: Props) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [hi, setHi] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const all = useMemo(
    () => (emptyOption ? [emptyOption as SearchOption, ...options] : options),
    [options, emptyOption]
  )

  const selectedLabel = useMemo(
    () => all.find((o) => o.value === value)?.label ?? "",
    [all, value]
  )

  const raw = query.trim()
  const words = useMemo(
    () => fold(raw).split(/\s+/).filter(Boolean),
    [raw]
  )
  const compactQ = useMemo(() => compact(raw), [raw])

  const filtered = useMemo(() => {
    if (words.length === 0) return all
    return all
      .filter((o) => match(`${o.label} ${o.sub ?? ""}`, words, compactQ))
      .sort((a, b) => score(b.label, words) - score(a.label, words))
  }, [all, words, compactQ])

  // Click ra ngoài → đóng, khôi phục nhãn đã chọn
  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false)
        setQuery("")
      }
    }
    document.addEventListener("mousedown", onDoc)
    return () => document.removeEventListener("mousedown", onDoc)
  }, [])

  useEffect(() => {
    setHi(0)
  }, [raw, open])

  function pick(v: string) {
    onChange(v)
    setOpen(false)
    setQuery("")
    inputRef.current?.blur()
  }

  function onKey(e: React.KeyboardEvent) {
    if (!open && (e.key === "ArrowDown" || e.key === "Enter")) {
      setOpen(true)
      return
    }
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setHi((i) => Math.min(i + 1, filtered.length - 1))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setHi((i) => Math.max(i - 1, 0))
    } else if (e.key === "Enter") {
      e.preventDefault()
      const o = filtered[hi]
      if (o) pick(o.value)
    } else if (e.key === "Escape") {
      setOpen(false)
      setQuery("")
      inputRef.current?.blur()
    }
  }

  return (
    <div ref={ref} className="relative flex-1">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        <input
          ref={inputRef}
          disabled={disabled}
          value={open ? query : selectedLabel}
          onFocus={() => {
            setOpen(true)
            setQuery("")
          }}
          onChange={(e) => {
            setQuery(e.target.value)
            setOpen(true)
          }}
          onKeyDown={onKey}
          placeholder={placeholder}
          className="h-10 w-full rounded-md border border-gray-300 bg-white pl-9 pr-9 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary disabled:bg-gray-100"
        />
        <ChevronsUpDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
      </div>

      {open && (
        <div
          ref={listRef}
          className="absolute z-50 mt-1 max-h-72 w-full overflow-auto rounded-md border border-gray-200 bg-white py-1 shadow-lg"
        >
          {filtered.length === 0 ? (
            <div className="px-3 py-3 text-sm text-gray-400">
              Không tìm thấy “{query}”
              <span className="mt-1 block text-[11px] opacity-70">
                Gõ vài từ bất kỳ, không cần đúng thứ tự — VD “max 14 pro”
              </span>
            </div>
          ) : (
            filtered.map((o, i) => (
              <button
                type="button"
                key={o.value || "__empty__"}
                onMouseEnter={() => setHi(i)}
                onClick={() => pick(o.value)}
                className={`flex w-full items-start gap-2 px-3 py-2 text-left text-sm ${
                  i === hi ? "bg-primary/10" : ""
                } ${o.value === value ? "font-semibold" : ""}`}
              >
                <span className="flex-1">
                  <span className="block">{o.label}</span>
                  {o.sub && (
                    <span className="block text-xs text-gray-500">{o.sub}</span>
                  )}
                </span>
                {o.value === value && (
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                )}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}