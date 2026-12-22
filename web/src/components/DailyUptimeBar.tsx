import type { DailyUptime } from '../api/types.ts'
import { formatPct } from '../lib/format.ts'

const dayLabel = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })

/** Green from 99.9 %, amber from 99 %, red below; the same thresholds as the uptime badge. */
function dayClass(pct: number | null): string {
  if (pct === null) return 'bg-no-data'
  if (pct >= 99.9) return 'bg-up'
  if (pct >= 99) return 'bg-warning'
  return 'bg-down'
}

/** One segment per UTC day, oldest on the left; each segment's tooltip gives the day and its uptime. */
export function DailyUptimeBar({ days }: { days: DailyUptime[] }) {
  const withData = days.filter((d) => d.uptimePct !== null)
  const worst = withData.toSorted((a, b) => (a.uptimePct ?? 0) - (b.uptimePct ?? 0))[0]
  const summary = worst
    ? `${withData.length} of the last ${days.length} days with data; lowest ${formatPct(worst.uptimePct)} on ${dayLabel.format(Date.parse(worst.date))}`
    : `No data in the last ${days.length} days`

  return (
    <div role="img" aria-label={summary} className="flex h-8 gap-px">
      {days.map((d) => (
        <span
          key={d.date}
          title={`${dayLabel.format(Date.parse(d.date))}: ${d.uptimePct === null ? 'no data' : `${formatPct(d.uptimePct)} uptime`}`}
          data-day={d.date}
          className={`min-w-0 flex-1 rounded-[1px] transition-opacity hover:opacity-70 ${dayClass(d.uptimePct)}`}
        />
      ))}
    </div>
  )
}
