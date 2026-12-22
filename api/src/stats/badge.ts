/**
 * A flat "label | message" badge in the familiar README style, as an SVG
 * string. Text widths are estimated; textLength makes each text fit its box
 * exactly, so an estimate that is a little off only squeezes or spreads it.
 */
export function renderBadge(label: string, message: string, color: string): string {
  const width = (text: string) => Math.round(text.length * 7) + 12;
  const lw = width(label);
  const mw = width(message);
  const total = lw + mw;
  const title = escapeXml(`${label}: ${message}`);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${total}" height="20" role="img" aria-label="${title}">`,
    `<title>${title}</title>`,
    `<clipPath id="r"><rect width="${total}" height="20" rx="3"/></clipPath>`,
    `<g clip-path="url(#r)"><rect width="${lw}" height="20" fill="#555"/><rect x="${lw}" width="${mw}" height="20" fill="${color}"/></g>`,
    `<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">`,
    `<text x="${lw / 2}" y="14" textLength="${lw - 12}">${escapeXml(label)}</text>`,
    `<text x="${lw + mw / 2}" y="14" textLength="${mw - 12}">${escapeXml(message)}</text>`,
    `</g></svg>`,
  ].join('');
}

function escapeXml(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!,
  );
}

/** Badge colours, dark enough for white text (contrast at least 4.5:1). */
export const BADGE_COLORS = {
  good: '#1a7f37',
  warning: '#9a6700',
  critical: '#cf222e',
  neutral: '#6e7781',
  info: '#0969da',
} as const;

/** Green from 99.9 %, amber from 99 %, red below, grey without data. */
export function uptimeColor(pct: number | null): string {
  if (pct === null) return BADGE_COLORS.neutral;
  if (pct >= 99.9) return BADGE_COLORS.good;
  if (pct >= 99) return BADGE_COLORS.warning;
  return BADGE_COLORS.critical;
}
