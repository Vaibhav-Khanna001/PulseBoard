import { parseEvent } from './live-event.js';

describe('parseEvent', () => {
  it('accepts a check event', () => {
    const e = { type: 'check', monitorId: 'm1', name: 'API', status: 'DOWN', previousStatus: 'UP' };
    expect(parseEvent(JSON.stringify(e))).toEqual(e);
  });

  it('drops anything else instead of throwing', () => {
    for (const payload of [
      undefined,
      '',
      'not json',
      '{}',
      '{"type":"other"}',
      '{"type":"check"}',
      'null',
    ]) {
      expect(parseEvent(payload)).toBeNull();
    }
  });
});
