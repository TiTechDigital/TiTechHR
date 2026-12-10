import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { tr } from '../i18n/translate'

const COLORS = [
  '#2563eb',
  '#16a34a',
  '#d97706',
  '#9333ea',
  '#dc2626',
  '#0891b2',
  '#64748b',
  '#db2777',
]

export function BarSeries({
  data,
  x,
  series,
  height = 240,
  stacked = false,
}: {
  data: Record<string, unknown>[]
  x: string
  series: string[]
  height?: number
  stacked?: boolean
}) {
  return (
    <div
      role='img'
      aria-label={`Bar chart of ${series.join(', ')} by ${x}`}
      style={{ height }}
    >
      <ResponsiveContainer width='100%' height='100%'>
        <BarChart data={data} margin={{ left: -16, right: 8, top: 8 }}>
          <CartesianGrid strokeDasharray='3 3' vertical={false} />
          <XAxis dataKey={x} tick={{ fontSize: 11 }} interval={0} />
          <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
          <Tooltip />
          {series.length > 1 && (
            <Legend
              formatter={(v) => <span className='text-foreground'>{v}</span>}
            />
          )}
          {series.map((s, i) => (
            <Bar
              key={s}
              dataKey={s}
              stackId={stacked ? 'a' : undefined}
              fill={COLORS[i % COLORS.length]}
              radius={[3, 3, 0, 0]}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export function LineSeries({
  data,
  x,
  series,
  height = 240,
}: {
  data: Record<string, unknown>[]
  x: string
  series: string[]
  height?: number
}) {
  return (
    <div
      role='img'
      aria-label={`Line chart of ${series.join(', ')} by ${x}`}
      style={{ height }}
    >
      <ResponsiveContainer width='100%' height='100%'>
        <LineChart data={data} margin={{ left: -16, right: 8, top: 8 }}>
          <CartesianGrid strokeDasharray='3 3' vertical={false} />
          <XAxis dataKey={x} tick={{ fontSize: 11 }} />
          <YAxis tick={{ fontSize: 11 }} />
          <Tooltip />
          {series.map((s, i) => (
            <Line
              key={s}
              dataKey={s}
              stroke={COLORS[i % COLORS.length]}
              strokeWidth={2}
              dot
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

export function Donut({
  data,
  height = 240,
}: {
  data: { name: string; value: number }[]
  height?: number
}) {
  return (
    <div role='img' aria-label={tr('Distribution chart')} style={{ height }}>
      <ResponsiveContainer width='100%' height='100%'>
        <PieChart>
          <Pie
            data={data}
            dataKey='value'
            nameKey='name'
            innerRadius='55%'
            outerRadius='85%'
            paddingAngle={2}
          >
            {data.map((_, i) => (
              <Cell key={i} fill={COLORS[i % COLORS.length]} />
            ))}
          </Pie>
          <Tooltip />
          <Legend
            formatter={(v) => <span className='text-foreground'>{v}</span>}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  )
}
