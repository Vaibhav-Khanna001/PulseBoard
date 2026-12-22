import { Area, AreaChart, CartesianGrid, ReferenceLine, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts'
import type { SeriesPoint, StatsRange } from '../api/types.ts'
import { formatMs, formatPct } from '../lib/format.ts'

// Chart ink comes from the design tokens in index.css.
const SERIES = '#257de0'
const GRID = '#e7e7e7'
const AXIS_TEXT = '#666666'
const CROSSHAIR = '#c2c2c2'

const HOUR = 3_600_000
const DAY = 24 * HOUR
const WINDOW_MS: Record<StatsRange, number> = { '1h': HOUR, '24h': DAY, '7d': 7 * DAY, '30d': 30 * DAY, '90d': 90 * DAY }
const BUCKET_LABEL: Record<StatsRange, string> = {
  '1h': 'minute',
  '24h': '15 minutes',
  '7d': '2 hours',
  '30d': '6 hours',
  '90d': 'day',
}
const BUCKET_MS: Record<StatsRange, number> = { '1h': 60_000, '24h': HOUR / 4, '7d': 2 * HOUR, '30d': 6 * HOUR, '90d': DAY }

interface Point {
  t: number
  avgMs: number | null
  uptimePct: number | null
  checks: number
}

/**
 * The API returns only buckets that have checks. Insert an empty point for
 * each missing bucket so the line breaks there instead of drawing a straight
 * segment across a period with no data (for example while the API was down).
 */
function withGaps(points: Point[], stepMs: number): Point[] {
  const out: Point[] = []
  for (const p of points) {
    const prev = out.at(-1)
    if (prev) for (let t = prev.t + stepMs; t < p.t; t += stepMs) out.push({ t, avgMs: null, uptimePct: null, checks: 0 })
    out.push(p)
  }
  return out
}

const tickTime = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })
const tickDay = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric' })
const tickDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })
const TICK_FORMAT: Record<StatsRange, Intl.DateTimeFormat> = {
  '1h': tickTime,
  '24h': tickTime,
  '7d': tickDay,
  '30d': tickDate,
  '90d': tickDate,
}
const tooltipTime = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

/**
 * Average response time per bucket, for successful checks only. Buckets where
 * every check failed, and buckets with no checks at all, show as gaps rather
 * than zeros. The x-axis spans the whole selected window, so missing history
 * is visible too.
 */
export function LatencyChart({
  series,
  range,
  p95Ms,
  now,
}: {
  series: SeriesPoint[]
  range: StatsRange
  p95Ms: number | null
  now: number
}) {
  const data: Point[] = series.map((p) => ({ t: Date.parse(p.bucket), avgMs: p.avgMs, uptimePct: p.uptimePct, checks: p.checks }))
  const format = TICK_FORMAT[range]

  return (
    <figure>
      <figcaption className="sr-only">
        Average response time per {BUCKET_LABEL[range]} over the last {range}
      </figcaption>
      <AreaChart
        responsive
        data={withGaps(data, BUCKET_MS[range])}
        margin={{ top: 16, right: 8, bottom: 0, left: 0 }}
        style={{ width: '100%', height: 240 }}
      >
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis
          dataKey="t"
          type="number"
          scale="time"
          domain={[now - WINDOW_MS[range], now]}
          tickFormatter={(t: number) => format.format(t)}
          tick={{ fill: AXIS_TEXT, fontSize: 12 }}
          tickLine={false}
          axisLine={{ stroke: CROSSHAIR }}
          minTickGap={32}
        />
        <YAxis
          tickFormatter={(ms: number) => `${ms} ms`}
          tick={{ fill: AXIS_TEXT, fontSize: 12 }}
          tickLine={false}
          axisLine={false}
          width={64}
          allowDecimals={false}
        />
        <Tooltip
          cursor={{ stroke: CROSSHAIR, strokeWidth: 1 }}
          content={(props: TooltipContentProps) => <ChartTooltip {...props} range={range} />}
        />
        {p95Ms !== null && (
          <ReferenceLine
            y={p95Ms}
            stroke={AXIS_TEXT}
            strokeWidth={1.5}
            strokeDasharray="6 4"
            label={{ value: `p95 ${formatMs(p95Ms)}`, position: 'insideTopRight', fill: AXIS_TEXT, fontSize: 12 }}
          />
        )}
        <Area
          type="monotone"
          dataKey="avgMs"
          name="Average response time"
          stroke={SERIES}
          strokeWidth={2}
          fill={SERIES}
          fillOpacity={0.1}
          dot={false}
          activeDot={{ r: 4, stroke: '#ffffff', strokeWidth: 2, fill: SERIES }}
          isAnimationActive={false}
        />
      </AreaChart>

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-ink-muted hover:text-ink">View as table</summary>
        <div className="mt-2 max-h-64 overflow-auto rounded-lg border border-black/10">
          <table className="w-full text-left tabular-nums">
            <thead className="sticky top-0 bg-page text-xs text-ink-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Bucket start</th>
                <th className="px-3 py-2 font-medium">Average</th>
                <th className="px-3 py-2 font-medium">Uptime</th>
                <th className="px-3 py-2 font-medium">Checks</th>
              </tr>
            </thead>
            <tbody>
              {[...data].reverse().map((p) => (
                <tr key={p.t} className="border-t border-black/5">
                  <td className="px-3 py-1.5">{tooltipTime.format(p.t)}</td>
                  <td className="px-3 py-1.5">{formatMs(p.avgMs)}</td>
                  <td className="px-3 py-1.5">{formatPct(p.uptimePct)}</td>
                  <td className="px-3 py-1.5">{p.checks}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  )
}

function ChartTooltip({ active, payload, range }: TooltipContentProps & { range: StatsRange }) {
  const point = payload?.[0]?.payload as Point | undefined
  if (!active || !point) return null
  return (
    <div className="rounded-lg border border-black/10 bg-surface px-3 py-2 text-sm shadow-lg">
      <p className="text-base font-semibold tabular-nums text-ink">
        {point.avgMs !== null ? formatMs(point.avgMs) : point.checks === 0 ? 'No checks' : 'No successful checks'}
      </p>
      <p className="flex items-center gap-1.5 text-xs text-ink-muted">
        <span className="inline-block h-0.5 w-3 rounded" style={{ background: SERIES }} aria-hidden="true" />
        Average response time
      </p>
      <p className="mt-1.5 text-xs tabular-nums text-ink-muted">
        {tooltipTime.format(point.t)} · {BUCKET_LABEL[range]} bucket
        {point.checks > 0 && (
          <>
            <br />
            {formatPct(point.uptimePct)} up · {point.checks} {point.checks === 1 ? 'check' : 'checks'}
          </>
        )}
      </p>
    </div>
  )
}
