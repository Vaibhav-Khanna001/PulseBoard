import { setTheme, useTheme, type Theme } from '../lib/theme.ts'

const NEXT: Record<Theme, Theme> = { system: 'light', light: 'dark', dark: 'system' }
const LABEL: Record<Theme, string> = { system: 'Auto', light: 'Light', dark: 'Dark' }

/** One button that cycles Auto (follows the OS), Light and Dark. */
export function ThemeToggle() {
  const theme = useTheme()
  return (
    <button
      type="button"
      onClick={() => setTheme(NEXT[theme])}
      aria-label={`Theme: ${LABEL[theme]}. Switch to ${LABEL[NEXT[theme]]}`}
      title="Change theme"
      className="rounded-md px-2 py-1 text-sm text-ink-muted hover:bg-black/5 hover:text-ink"
    >
      {LABEL[theme]}
    </button>
  )
}
