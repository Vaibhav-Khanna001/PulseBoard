import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateMonitorDto } from './create-monitor.dto.js';

async function errorsFor(body: Record<string, unknown>): Promise<string[]> {
  const dto = plainToInstance(CreateMonitorDto, body);
  const errors = await validate(dto);
  return errors.flatMap((e) => Object.values(e.constraints ?? {}));
}

const valid = { name: 'Example', url: 'https://example.com' };

describe('CreateMonitorDto', () => {
  it('accepts a minimal monitor', async () => {
    expect(await errorsFor(valid)).toEqual([]);
  });

  it('accepts localhost URLs (used by the demo monitors)', async () => {
    expect(await errorsFor({ ...valid, url: 'http://localhost:3000/api/health' })).toEqual([]);
  });

  it.each(['not a url', 'ftp://example.com', 'example.com'])('rejects the URL %s', async (url) => {
    expect(await errorsFor({ ...valid, url })).toContain('url must be a URL address');
  });

  it('requires a name', async () => {
    expect(await errorsFor({ url: valid.url })).toContain('name should not be empty');
  });

  it('rejects a name made only of spaces', async () => {
    expect(await errorsFor({ ...valid, name: '   ' })).toContain('name should not be empty');
  });

  it('enforces the interval range', async () => {
    expect(await errorsFor({ ...valid, intervalSeconds: 5 })).toContain(
      'intervalSeconds must not be less than 10',
    );
    expect(await errorsFor({ ...valid, intervalSeconds: 90000 })).toContain(
      'intervalSeconds must not be greater than 86400',
    );
    expect(await errorsFor({ ...valid, intervalSeconds: 86400 })).toEqual([]); // daily heartbeats
  });

  it('only allows GET and HEAD', async () => {
    expect(await errorsFor({ ...valid, method: 'HEAD' })).toEqual([]);
    expect(await errorsFor({ ...valid, method: 'POST' })).toContain(
      'method must be one of the following values: GET, HEAD',
    );
  });

  it('allows expectedStatus to be null', async () => {
    expect(await errorsFor({ ...valid, expectedStatus: null })).toEqual([]);
  });
  describe('webhookUrl', () => {
    it.each([
      'https://hooks.slack.com/services/T0/B0/xyz',
      'https://discord.com/api/webhooks/1/abc',
      'http://localhost:4000/hook',
    ])('accepts %s', async (webhookUrl) => {
      expect(await errorsFor({ ...valid, webhookUrl })).toEqual([]);
    });

    it.each(['not a url', 'ftp://example.com/hook'])('rejects %s', async (webhookUrl) => {
      expect(await errorsFor({ ...valid, webhookUrl })).toContain(
        'webhookUrl must be an http(s) URL',
      );
    });

    it('treats a blank value as "no webhook"', async () => {
      const dto = plainToInstance(CreateMonitorDto, { ...valid, webhookUrl: '  ' });
      expect(dto.webhookUrl).toBeNull();
      expect(await validate(dto)).toEqual([]);
    });
  });
});
