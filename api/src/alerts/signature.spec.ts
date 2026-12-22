import { createHmac } from 'node:crypto';
import { signatureHeader, verifySignature } from './signature.js';

const secret = 'whsec_test';
const body = '{"event":"incident.opened"}';
const t = 1_800_000_000;

describe('webhook signatures', () => {
  it('is HMAC-SHA256 over "timestamp.body", as receivers will compute it', () => {
    const v1 = createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
    expect(signatureHeader(secret, body, t)).toBe(`t=${t},v1=${v1}`);
  });

  it('verifies a fresh signature for the same body and secret', () => {
    expect(verifySignature(secret, body, signatureHeader(secret, body, t), t + 10)).toBe(true);
  });

  it('rejects a changed body, another secret, a replay and garbage', () => {
    const header = signatureHeader(secret, body, t);
    expect(verifySignature(secret, body.replace('opened', 'resolved'), header, t)).toBe(false);
    expect(verifySignature('whsec_other', body, header, t)).toBe(false);
    expect(verifySignature(secret, body, header, t + 301)).toBe(false); // older than 5 minutes
    expect(verifySignature(secret, body, 'v1=abc', t)).toBe(false);
    expect(verifySignature(secret, body, `t=${t},v1=zz`, t)).toBe(false);
  });
});
