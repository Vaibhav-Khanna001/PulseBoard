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
  describe('channelIds', () => {
    const id = '0b5f4a1e-3c1d-4b8e-9f2a-6d7c8e9f0a1b';
    it('accepts a list of channel ids, or none', async () => {
      expect(await errorsFor({ ...valid, channelIds: [id] })).toEqual([]);
      expect(await errorsFor({ ...valid, channelIds: [] })).toEqual([]);
    });

    it('rejects ids that are not UUIDs, and duplicates', async () => {
      expect(await errorsFor({ ...valid, channelIds: ['slack'] })).toContain(
        'each value in channelIds must be a UUID',
      );
      expect(await errorsFor({ ...valid, channelIds: [id, id] })).toContain(
        "All channelIds's elements must be unique",
      );
    });
  });
});
