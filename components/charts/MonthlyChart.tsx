'use client'

import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts'

interface Props {
  monthCounts: Record<string, number> // "YYYY-MM" → count
  barColor?: string
  tickColor?: string
  tooltipColor?: string
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function MonthlyChart({ monthCounts, barColor = '#CE93D8', tickColor = '#9ca3af', tooltipColor = '#1f2937' }: Props) {
  const entries = Object.entries(monthCounts).sort(([a], [b]) => a.localeCompare(b))
  const spansYears = new Set(entries.map(([m]) => m.slice(0, 4))).size > 1
  const data = entries.map(([month, count]) => {
    const [y, m] = month.split('-')
    return { month: spansYears && m === '01' ? `Jan ${y.slice(2)}` : MONTHS[+m - 1], count }
  })

  if (data.length === 0) {
    return <p className="text-sm text-gray-400 py-8 text-center">No data yet</p>
  }

  return (
    <ResponsiveContainer width="100%" height={180}>
      <BarChart data={data} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
        <XAxis dataKey="month" tick={{ fontSize: 11, fill: tickColor }} axisLine={false} tickLine={false} interval={0} />
        <YAxis tick={{ fontSize: 11, fill: tickColor }} axisLine={false} tickLine={false} allowDecimals={false} />
        <Tooltip
          contentStyle={{ borderRadius: 10, border: 'none', background: 'rgba(255,255,255,0.9)', backdropFilter: 'blur(8px)', fontSize: 12, color: tooltipColor }}
          itemStyle={{ color: tooltipColor }}
          labelStyle={{ color: tooltipColor }}
          cursor={{ fill: 'rgba(255,255,255,0.08)' }}
        />
        <Bar dataKey="count" name="classes" radius={[6, 6, 0, 0]}>
          {data.map((_, i) => (
            <Cell key={i} fill={barColor} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}
