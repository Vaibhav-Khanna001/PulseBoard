import { createHmac, timingSafeEqual } from 'node:crypto';

/** Receivers should refuse signatures older than this, which stops replays. */
export const SIGNATURE_TOLERANCE_SECONDS = 300;

/**
 * The X-PulseBoard-Signature header for a webhook body: `t=<unix seconds>,v1=<hex>`,
 * where v1 is HMAC-SHA256 over `${t}.${body}` with the channel's signing secret.
 * Signing the timestamp with the body lets a receiver reject old, replayed requests.
 */
export function signatureHeader(secret: string, body: string, timestamp: number): string {
  return `t=${timestamp},v1=${hmac(secret, `${timestamp}.${body}`)}`;
}

/**
 * What a receiver does, in a few lines: true if the header was made with this
 * secret for exactly this body, within the tolerance. Compared in constant time.
 */
export function verifySignature(
  secret: string,
  body: string,
  header: string,
  now = Math.floor(Date.now() / 1000),
): boolean {
  const parts = new Map(header.split(',').map((p) => p.split('=', 2) as [string, string]));
  const t = Number(parts.get('t'));
  const v1 = parts.get('v1') ?? '';
  if (!Number.isInteger(t) || Math.abs(now - t) > SIGNATURE_TOLERANCE_SECONDS) return false;
  const expected = Buffer.from(hmac(secret, `${t}.${body}`), 'hex');
  const given = Buffer.from(v1, 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

function hmac(secret: string, data: string): string {
  return createHmac('sha256', secret).update(data).digest('hex');
}
