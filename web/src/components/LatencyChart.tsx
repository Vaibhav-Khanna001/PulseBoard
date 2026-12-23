import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts'
import type { SeriesPoint, StatsRange } from '../api/types.ts'
import { formatMs, formatPct } from '../lib/format.ts'

// Chart ink comes from the design tokens in index.css, so it follows the theme.
const GRID = 'var(--color-hairline)'
const AXIS_TEXT = 'var(--color-ink-muted)'
const CROSSHAIR = 'var(--color-axis)'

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

/**
 * Percentiles are ordered, so they share one hue, light to dark (an ordinal
 * ramp, validated in both themes: the faint end still clears 2:1 on the surface).
 */
const PERCENTILES = [
  // dy: p99 >= p95 >= p50, so fixed offsets keep the end labels at least 12 px apart.
  { key: 'p50Ms', label: 'p50', name: 'Median (p50)', color: 'var(--color-p50)', dy: 16 },
  { key: 'p95Ms', label: 'p95', name: '95th percentile', color: 'var(--color-p95)', dy: 4 },
  { key: 'p99Ms', label: 'p99', name: '99th percentile', color: 'var(--color-p99)', dy: -8 },
] as const

interface Point {
  t: number
  p50Ms: number | null
  p95Ms: number | null
  p99Ms: number | null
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
    if (prev) {
      for (let t = prev.t + stepMs; t < p.t; t += stepMs) {
        out.push({ t, p50Ms: null, p95Ms: null, p99Ms: null, uptimePct: null, checks: 0 })
      }
    }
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
 * p50, p95 and p99 response time per bucket, for successful checks only.
 * Buckets where every check failed, and buckets with no checks at all, show as
 * gaps rather than zeros. The x-axis spans the whole selected window, so
 * missing history is visible too.
 */
export function LatencyChart({ series, range, now }: { series: SeriesPoint[]; range: StatsRange; now: number }) {
  const data: Point[] = series.map((p) => ({ ...p, t: Date.parse(p.bucket) }))
  const format = TICK_FORMAT[range]
  // Index labels against the drawn points: withGaps inserts empty points, so an index into `data` would not match.
  const points = withGaps(data, BUCKET_MS[range])
  const last = points.length - 1

  return (
    <figure>
      <figcaption className="sr-only">
        Median, 95th and 99th percentile response time per {BUCKET_LABEL[range]} over the last {range}
      </figcaption>
      <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted" aria-hidden="true">
        {PERCENTILES.map((p) => (
          <li key={p.key} className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 rounded" style={{ background: p.color }} />
            {p.name}
          </li>
        ))}
      </ul>
      <LineChart
        responsive
        data={points}
        margin={{ top: 16, right: 36, bottom: 0, left: 0 }}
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
          tickFormatter={(ms: number) => formatMs(ms)}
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
        {PERCENTILES.map((p) => (
          <Line
            key={p.key}
            type="monotone"
            dataKey={p.key}
            name={p.name}
            stroke={p.color}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, stroke: 'var(--color-surface)', strokeWidth: 2, fill: p.color }}
            isAnimationActive={false}
            // Direct label at the end of each line, on the latest bucket only.
            label={({ index, x, y }: { index?: number; x?: number | string; y?: number | string }) =>
              index === last && points[last]?.[p.key] != null ? (
                <text x={Number(x) + 6} y={Number(y)} dy={p.dy} fontSize={11} fill={AXIS_TEXT}>
                  {p.label}
                </text>
              ) : null
            }
          />
        ))}
      </LineChart>

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-ink-muted hover:text-ink">View as table</summary>
        <div className="mt-2 max-h-64 overflow-auto rounded-lg border border-black/10">
          <table className="w-full text-left tabular-nums">
            <thead className="sticky top-0 bg-page text-xs text-ink-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Bucket start</th>
                <th className="px-3 py-2 font-medium">p50</th>
                <th className="px-3 py-2 font-medium">p95</th>
                <th className="px-3 py-2 font-medium">p99</th>
                <th className="px-3 py-2 font-medium">Uptime</th>
                <th className="px-3 py-2 font-medium">Checks</th>
              </tr>
            </thead>
            <tbody>
              {[...data].reverse().map((p) => (
                <tr key={p.t} className="border-t border-black/5">
                  <td className="px-3 py-1.5">{tooltipTime.format(p.t)}</td>
                  <td className="px-3 py-1.5">{formatMs(p.p50Ms)}</td>
                  <td className="px-3 py-1.5">{formatMs(p.p95Ms)}</td>
                  <td className="px-3 py-1.5">{formatMs(p.p99Ms)}</td>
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
      {point.p50Ms === null ? (
        <p className="text-base font-semibold text-ink">{point.checks === 0 ? 'No checks' : 'No successful checks'}</p>
      ) : (
        <dl className="grid grid-cols-[auto_auto] items-center gap-x-3 gap-y-0.5">
          {[...PERCENTILES].reverse().map((p) => (
            <div key={p.key} className="contents">
              <dt className="flex items-center gap-1.5 text-xs text-ink-muted">
                <span className="inline-block h-0.5 w-3 rounded" style={{ background: p.color }} aria-hidden="true" />
                {p.label}
              </dt>
              <dd className="text-right font-semibold tabular-nums text-ink">{formatMs(point[p.key])}</dd>
            </div>
          ))}
        </dl>
      )}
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
