/**
 * Turns an incident event into the JSON body for a webhook.
 *
 * Pure functions with no I/O, so every format is unit-tested. Slack and Discord
 * reject each other's payloads, so the format is picked from the webhook's host;
 * any other URL receives a structured JSON event it can parse.
 */

export const ALERT_CHANNELS = ['slack', 'discord', 'webhook'] as const;
export type AlertChannel = (typeof ALERT_CHANNELS)[number];

export type AlertEventType =
  | 'incident.opened'
  | 'incident.resolved'
  | 'slo.page'
  | 'slo.ticket'
  | 'slo.recovered'
  | 'test';

/** Burn-rate facts for the slo.* events. */
export interface SloAlertFacts {
  /** Availability objective in percent. */
  target: number;
  /** The rule's long window ("1h" for a page, "6h" for a ticket) and its burn rate. */
  window: string;
  burnRate: number | null;
  budgetRemainingPct: number;
}

export interface AlertEvent {
  type: AlertEventType;
  monitor: { id: string; name: string; url: string };
  /** Why the monitor went down (the failed check's error). */
  cause: string | null;
  startedAt: Date;
  /** Set when the incident is resolved. */
  resolvedAt: Date | null;
  /** Link to the monitor's page in PulseBoard, when PUBLIC_URL is configured. */
  link: string | null;
  /** Set on slo.* events. */
  slo?: SloAlertFacts;
}

const COLORS = { down: 0xdc2626, up: 0x16a34a, warn: 0xd97706, test: 0x2563eb } as const;

const EMOJI: Record<AlertEventType, string> = {
  'incident.opened': '🔴',
  'incident.resolved': '🟢',
  'slo.page': '🚨',
  'slo.ticket': '🟠',
  'slo.recovered': '🟢',
  test: '🔔',
};

const COLOR: Record<AlertEventType, number> = {
  'incident.opened': COLORS.down,
  'incident.resolved': COLORS.up,
  'slo.page': COLORS.down,
  'slo.ticket': COLORS.warn,
  'slo.recovered': COLORS.up,
  test: COLORS.test,
};

export function detectChannel(webhookUrl: string): AlertChannel {
  const { hostname, pathname } = new URL(webhookUrl);
  if (hostname === 'hooks.slack.com') return 'slack';
  if (
    (hostname === 'discord.com' || hostname === 'discordapp.com') &&
    pathname.startsWith('/api/webhooks/')
  ) {
    return 'discord';
  }
  return 'webhook';
}

/** "1h 5m", "2m 10s", "45s". */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  if (m > 0) return sec > 0 ? `${m}m ${sec}s` : `${m}m`;
  return `${sec}s`;
}

export function durationSeconds(e: AlertEvent): number | null {
  if (!e.resolvedAt) return null;
  return Math.round((e.resolvedAt.getTime() - e.startedAt.getTime()) / 1000);
}

function burnText(slo: SloAlertFacts | undefined): string {
  if (!slo) return '';
  const rate = slo.burnRate === null ? '' : `${slo.burnRate}x over the last ${slo.window}, `;
  const left =
    slo.budgetRemainingPct > 0 ? `${slo.budgetRemainingPct} % of budget left` : 'budget used up';
  return ` (${rate}SLO ${slo.target} %, ${left})`;
}

/** One-line summary without markup, e.g. "Payments API is down: HTTP 500". */
export function summary(e: AlertEvent): string {
  const name = e.monitor.name;
  switch (e.type) {
    case 'slo.page':
      return `${name} is burning its error budget fast${burnText(e.slo)}`;
    case 'slo.ticket':
      return `${name} is burning its error budget${burnText(e.slo)}`;
    case 'slo.recovered':
      return `${name} is back within its error budget burn rate${burnText(e.slo)}`;
    case 'incident.opened':
      return `${name} is down: ${e.cause ?? 'check failed'}`;
    case 'incident.resolved':
      return `${name} is back up after ${formatDuration(durationSeconds(e) ?? 0)}`;
    case 'test':
      return `Test alert for ${name}: alerts from PulseBoard will arrive here`;
  }
}

const emoji = (type: AlertEventType) => EMOJI[type];
const color = (type: AlertEventType) => COLOR[type];

export function buildPayload(
  channel: AlertChannel,
  e: AlertEvent,
): Record<string, unknown> {
  const text = `${emoji(e.type)} ${summary(e)}`;

  if (channel === 'slack') {
    // Slack incoming webhook: mrkdwn text; <url|label> is Slack's link syntax.
    const lines = [`${emoji(e.type)} *${summary(e)}*`, e.monitor.url];
    if (e.link) lines.push(`<${e.link}|Open in PulseBoard>`);
    return { text: lines.join('\n') };
  }

  if (channel === 'discord') {
    // Discord execute-webhook: an embed with a status colour.
    return {
      username: 'PulseBoard',
      embeds: [
        {
          title: text,
          description: e.monitor.url,
          color: color(e.type),
          timestamp: (e.resolvedAt ?? e.startedAt).toISOString(),
          ...(e.link ? { url: e.link } : {}),
        },
      ],
    };
  }

  // Any other endpoint: a structured event, plus `text` for chat tools that expect it.
  return {
    event: e.type,
    text,
    monitor: e.monitor,
    ...(e.slo
      ? { slo: e.slo }
      : {
          incident: {
            cause: e.cause,
            startedAt: e.startedAt.toISOString(),
            resolvedAt: e.resolvedAt?.toISOString() ?? null,
            durationSeconds: durationSeconds(e),
          },
        }),
    link: e.link,
  };
}
