"use client"

import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from "recharts"

// ==========================================
// LINE CHART - Doanh thu + Lãi 30 ngày
// ==========================================

type DailyData = {
  date: string
  label: string
  revenue: number
  profit: number
  orderCount: number
}

// Format VND ngắn cho trục Y: 22.990.000 → "23tr"
function formatShortVND(v: number): string {
  if (v >= 1_000_000_000) return (v / 1_000_000_000).toFixed(1) + "tỷ"
  if (v >= 1_000_000) return (v / 1_000_000).toFixed(0) + "tr"
  if (v >= 1_000) return (v / 1_000).toFixed(0) + "k"
  return v.toString()
}

function formatFullVND(v: number): string {
  return v.toLocaleString("vi-VN") + " đ"
}

// Custom tooltip
function ChartTooltip({ active, payload }: any) {
  if (!active || !payload || !payload.length) return null
  return (
    <div className="rounded-md border bg-background p-3 shadow-md">
      <p className="text-xs font-semibold mb-1">
        {payload[0]?.payload?.label}
      </p>
      {payload.map((entry: any) => (
        <p key={entry.dataKey} className="text-xs">
          <span
            className="inline-block w-2 h-2 rounded-full mr-1"
            style={{ backgroundColor: entry.color }}
          />
          {entry.name}:{" "}
          <span className="font-semibold">
            {formatFullVND(entry.value)}
          </span>
        </p>
      ))}
    </div>
  )
}

export function DailyRevenueChart({ data }: { data: DailyData[] }) {
  return (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
        <XAxis
          dataKey="label"
          tick={{ fontSize: 11 }}
          interval={Math.floor(data.length / 10)}
        />
        <YAxis
          tick={{ fontSize: 11 }}
          tickFormatter={formatShortVND}
          width={50}
        />
        <Tooltip content={<ChartTooltip />} />
        <Legend
          verticalAlign="top"
          height={36}
          iconType="circle"
          wrapperStyle={{ fontSize: 12 }}
        />
        <Line
          type="monotone"
          dataKey="revenue"
          name="Doanh thu"
          stroke="#1C1917"
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 5 }}
        />
        <Line
          type="monotone"
          dataKey="profit"
          name="Lãi gộp"
          stroke="#B45309"
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 5 }}
        />
      </LineChart>
    </ResponsiveContainer>
  )
}

// ==========================================
// BAR CHART - Peak hours
// ==========================================

type HourlyData = {
  hour: number
  label: string
  revenue: number
  orderCount: number
}

function HourTooltip({ active, payload }: any) {
  if (!active || !payload || !payload.length) return null
  const data = payload[0].payload
  return (
    <div className="rounded-md border bg-background p-3 shadow-md">
      <p className="text-xs font-semibold mb-1">Giờ {data.label}</p>
      <p className="text-xs">
        Doanh thu: <span className="font-semibold">{formatFullVND(data.revenue)}</span>
      </p>
      <p className="text-xs">
        Số đơn: <span className="font-semibold">{data.orderCount}</span>
      </p>
    </div>
  )
}

export function HourlyRevenueChart({ data }: { data: HourlyData[] }) {
  // Chỉ hiện giờ có data hoặc trong khung 8h-22h
  const filtered = data.filter((d) => d.hour >= 7 && d.hour <= 22)

  // Tìm peak hour để highlight
  const maxRevenue = Math.max(...filtered.map((d) => d.revenue))

  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart data={filtered} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
        <YAxis
          tick={{ fontSize: 11 }}
          tickFormatter={formatShortVND}
          width={50}
        />
        <Tooltip content={<HourTooltip />} cursor={{ fill: "rgba(180,83,9,0.05)" }} />
        <Bar
          dataKey="revenue"
          name="Doanh thu"
          fill="#B45309"
          radius={[4, 4, 0, 0]}
        />
      </BarChart>
    </ResponsiveContainer>
  )
}