import { channelTargetErrors, targetHint } from './channels.service.js';

describe('channelTargetErrors', () => {
  it.each([
    ['slack', 'https://hooks.slack.com/services/T0/B0/xyz'],
    ['discord', 'https://discord.com/api/webhooks/1/abc'],
    ['discord', 'https://discordapp.com/api/webhooks/1/abc'],
    ['webhook', 'http://localhost:4000/hook'],
    ['teams', 'https://example.logic.azure.com/workflows/abc/triggers/manual/paths/invoke'],
    ['email', 'oncall@example.com'],
  ] as const)('accepts a %s channel at %s', (type, target) => {
    expect(channelTargetErrors(type, target)).toEqual([]);
  });

  it('refuses anything but an http(s) URL', () => {
    expect(channelTargetErrors('webhook', 'not a url')).toEqual(['target must be an http(s) URL']);
    expect(channelTargetErrors('webhook', 'ftp://example.com/x')).toEqual([
      'target must be an http(s) URL',
    ]);
  });

  it('refuses an email channel without an email address', () => {
    expect(channelTargetErrors('email', 'https://example.com')).toEqual([
      'target must be an email address',
    ]);
  });

  it('refuses a Slack or Discord channel on another host, look-alikes included', () => {
    expect(channelTargetErrors('slack', 'https://hooks.slack.com.evil.example/services/x')).toEqual(
      ['A slack channel needs a https://hooks.slack.com/… URL'],
    );
    expect(channelTargetErrors('discord', 'https://example.com/api/webhooks/1')).toEqual([
      'A discord channel needs a https://discord.com/api/webhooks/… URL',
    ]);
  });
});

describe('targetHint', () => {
  it('shows only the host, never the token in the path', () => {
    expect(
      targetHint({ type: 'slack', target: 'https://hooks.slack.com/services/T0/B0/secret' }),
    ).toBe('hooks.slack.com');
  });

  it('masks an email address', () => {
    expect(targetHint({ type: 'email', target: 'oncall@example.com' })).toBe('o•••@example.com');
  });
});
