"use client"

/** Ô số liệu nhỏ trong khối tổng hợp theo nhà cung cấp. */

/** Ô số liệu nhỏ trong khối tổng hợp theo nhà cung cấp */
export function SumBox({
  label,
  value,
  danger,
}: {
  label: string
  value: string
  danger?: boolean
}) {
  return (
    <div className="rounded-lg border bg-background p-2.5">
      <p className="text-[10px] uppercase text-muted-foreground">{label}</p>
      <p
        className={`mt-0.5 text-base font-bold tabular ${
          danger ? "text-red-600" : ""
        }`}
      >
        {value}
      </p>
    </div>
  )
}
