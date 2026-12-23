import {
  buildEmail,
  buildPayload,
  formatDuration,
  summary,
} from './alert-message.js';
import type { AlertEvent } from './alert-message.js';

const opened: AlertEvent = {
  type: 'incident.opened',
  monitor: {
    id: 'm1',
    name: 'Payments API',
    url: 'https://pay.example.com/health',
  },
  cause: 'HTTP 500',
  startedAt: new Date('2026-01-01T10:00:00Z'),
  resolvedAt: null,
  link: 'https://pulse.example.com/monitors/m1',
};
const resolved: AlertEvent = {
  ...opened,
  type: 'incident.resolved',
  resolvedAt: new Date('2026-01-01T10:02:10Z'),
};

describe('formatDuration', () => {
  it.each([
    [0, '0s'],
    [45, '45s'],
    [60, '1m'],
    [130, '2m 10s'],
    [3600, '1h'],
    [3900, '1h 5m'],
  ])('%i s -> %s', (seconds, text) => {
    expect(formatDuration(seconds)).toBe(text);
  });
});

describe('summary', () => {
  it('names the monitor and the cause when it goes down', () => {
    expect(summary(opened)).toBe('Payments API is down: HTTP 500');
  });

  it('gives the outage duration when it recovers', () => {
    expect(summary(resolved)).toBe('Payments API is back up after 2m 10s');
  });
});

describe('buildPayload', () => {
  it('sends Slack mrkdwn text with a link back to PulseBoard', () => {
    expect(buildPayload('slack', opened)).toEqual({
      text: '🔴 *Payments API is down: HTTP 500*\nhttps://pay.example.com/health\n<https://pulse.example.com/monitors/m1|Open in PulseBoard>',
    });
  });

  it('sends a coloured Discord embed', () => {
    expect(buildPayload('discord', resolved)).toEqual({
      username: 'PulseBoard',
      embeds: [
        {
          title: '🟢 Payments API is back up after 2m 10s',
          description: 'https://pay.example.com/health',
          color: 0x16a34a,
          timestamp: '2026-01-01T10:02:10.000Z',
          url: 'https://pulse.example.com/monitors/m1',
        },
      ],
    });
  });

  it('sends a structured event to any other endpoint', () => {
    expect(buildPayload('webhook', resolved)).toEqual({
      event: 'incident.resolved',
      text: '🟢 Payments API is back up after 2m 10s',
      monitor: opened.monitor,
      incident: {
        cause: 'HTTP 500',
        startedAt: '2026-01-01T10:00:00.000Z',
        resolvedAt: '2026-01-01T10:02:10.000Z',
        durationSeconds: 130,
      },
      link: 'https://pulse.example.com/monitors/m1',
    });
  });

  it('leaves out the link when PUBLIC_URL is not set', () => {
    const noLink = { ...opened, link: null };
    expect(buildPayload('slack', noLink)).toEqual({
      text: '🔴 *Payments API is down: HTTP 500*\nhttps://pay.example.com/health',
    });
    expect(buildPayload('discord', noLink).embeds).toEqual([
      expect.not.objectContaining({ url: expect.anything() }),
    ]);
  });
});

describe('SLO burn-rate alerts', () => {
  const page: AlertEvent = {
    ...opened,
    type: 'slo.page',
    cause: null,
    slo: { target: 99.9, window: '1h', burnRate: 20, budgetRemainingPct: 72.5 },
  };

  it('says how fast the budget burns and how much is left', () => {
    expect(summary(page)).toBe(
      'Payments API is burning its error budget fast (20x over the last 1h, SLO 99.9 %, 72.5 % of budget left)',
    );
    expect(summary({ ...page, type: 'slo.ticket' })).toMatch(
      /^Payments API is burning its error budget \(/,
    );
    const recovered = { ...page, type: 'slo.recovered' as const };
    expect(summary({ ...recovered, slo: { ...page.slo!, burnRate: null } })).toBe(
      'Payments API is back within its error budget burn rate (SLO 99.9 %, 72.5 % of budget left)',
    );
  });

  it('colours pages red and tickets amber on Discord', () => {
    expect(buildPayload('discord', page).embeds).toEqual([
      expect.objectContaining({ color: 0xdc2626, title: expect.stringMatching(/^🚨 /) }),
    ]);
    expect(buildPayload('discord', { ...page, type: 'slo.ticket' }).embeds).toEqual([
      expect.objectContaining({ color: 0xd97706, title: expect.stringMatching(/^🟠 /) }),
    ]);
  });

  it('says the budget is used up instead of a negative share', () => {
    expect(summary({ ...page, slo: { ...page.slo!, budgetRemainingPct: -2964.52 } })).toMatch(
      /, budget used up\)$/,
    );
  });

  it('sends the SLO facts instead of an incident to other endpoints', () => {
    const body = buildPayload('webhook', page);
    expect(body).toMatchObject({ event: 'slo.page', slo: page.slo });
    expect(body).not.toHaveProperty('incident');
  });
});

describe('Microsoft Teams', () => {
  it('sends an Adaptive Card in a message envelope, with a link button', () => {
    const body = buildPayload('teams', opened);
    expect(body).toMatchObject({
      type: 'message',
      attachments: [{ contentType: 'application/vnd.microsoft.card.adaptive' }],
    });
    const card = (body.attachments as { content: Record<string, unknown> }[])[0].content;
    expect(card).toMatchObject({
      type: 'AdaptiveCard',
      body: [
        { type: 'TextBlock', text: '🔴 Payments API is down: HTTP 500', color: 'Attention' },
        { type: 'TextBlock', text: 'https://pay.example.com/health' },
      ],
      actions: [{ type: 'Action.OpenUrl', url: 'https://pulse.example.com/monitors/m1' }],
    });
  });

  it('colours recoveries green and leaves out the button without a link', () => {
    const card = (
      buildPayload('teams', { ...resolved, link: null }).attachments as {
        content: Record<string, unknown>;
      }[]
    )[0].content;
    expect(card.body).toEqual([expect.objectContaining({ color: 'Good' }), expect.anything()]);
    expect(card).not.toHaveProperty('actions');
  });
});

describe('buildEmail', () => {
  it('puts the summary in the subject and the details in plain text', () => {
    const { subject, text } = buildEmail(resolved);
    expect(subject).toBe('🟢 Payments API is back up after 2m 10s');
    expect(text.split('\n')).toEqual([
      'Payments API is back up after 2m 10s',
      '',
      'Monitor: Payments API (https://pay.example.com/health)',
      'Cause: HTTP 500',
      'Started: 2026-01-01T10:00:00.000Z',
      'Resolved: 2026-01-01T10:02:10.000Z',
      '',
      'Open in PulseBoard: https://pulse.example.com/monitors/m1',
      '',
      '—',
      'Sent by PulseBoard. Change where alerts go on its Channels page.',
    ]);
  });
});

describe('degraded alerts', () => {
  const slow: AlertEvent = {
    ...opened,
    type: 'degraded.started',
    cause: 'responses took 1840 ms, over 1000 ms',
  };

  it('says the monitor is slow, and when it is normal again', () => {
    expect(summary(slow)).toBe('Payments API is slow: responses took 1840 ms, over 1000 ms');
    expect(summary({ ...slow, type: 'degraded.resolved', cause: null })).toBe(
      'Payments API is responding normally again',
    );
  });

  it('is amber in Discord and Teams, and not an incident in plain webhooks', () => {
    expect(buildPayload('discord', slow).embeds).toEqual([
      expect.objectContaining({ color: 0xd97706, title: expect.stringMatching(/^🟡 /) }),
    ]);
    const body = buildPayload('webhook', slow);
    expect(body).toMatchObject({
      event: 'degraded.started',
      degraded: { cause: slow.cause, at: '2026-01-01T10:00:00.000Z' },
    });
    expect(body).not.toHaveProperty('incident');
  });
});
