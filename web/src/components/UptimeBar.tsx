/**
 * The last N check results as a row of thin segments, oldest on the left.
 * It always draws `slots` segments, padding the oldest end with grey "no data",
 * so every bar on a page has the same width and the newest result sits at the
 * right edge.
 */
export function UptimeBar({
  values,
  slots,
  height = 'h-6',
}: {
  values: boolean[]
  slots: number
  height?: string
}) {
  const recent = values.slice(-slots)
  const cells: (boolean | null)[] = [...Array<null>(slots - recent.length).fill(null), ...recent]
  const up = recent.filter(Boolean).length
  const summary = recent.length
    ? `Last ${recent.length} checks: ${up} up, ${recent.length - up} down`
    : 'No checks yet'

  return (
    <div role="img" aria-label={summary} className={`flex gap-[2px] ${height}`}>
      {cells.map((value, i) => {
        const age = cells.length - 1 - i
        const when = age === 0 ? 'latest check' : `${age} check${age === 1 ? '' : 's'} before the latest`
        const label = value === null ? 'No data' : `${value ? 'Up' : 'Down'}, ${when}`
        return (
          <span
            key={i}
            title={label}
            className={`min-w-0 flex-1 rounded-[2px] transition-opacity hover:opacity-70 ${
              value === null ? 'bg-no-data' : value ? 'bg-up' : 'bg-down'
            }`}
          />
        )
      })}
    </div>
  )
}
