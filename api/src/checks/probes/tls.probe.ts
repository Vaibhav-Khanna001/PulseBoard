import { connect } from 'node:tls';
import { MONITOR_LIMITS } from '../../monitors/monitor.types.js';
import { down, onAbort, resolveHost } from './probe.js';
import type { CheckOutcome, CheckTarget, Probe, ProbeOptions } from './probe.js';

const DAY_MS = 86_400_000;

export interface CertificateFacts {
  authorized: boolean;
  authorizationError: string | null;
  validTo: Date;
}

/** Pure verdict on a certificate, so the rules are unit-tested without a TLS server. */
export function certificateError(
  cert: CertificateFacts,
  minDays: number,
  now: Date,
): string | null {
  if (cert.authorizationError === 'CERT_HAS_EXPIRED' || cert.validTo <= now) {
    return `Certificate expired on ${cert.validTo.toISOString().slice(0, 10)}`;
  }
  if (!cert.authorized)
    return `Certificate not trusted (${cert.authorizationError ?? 'unknown reason'})`;
  const daysLeft = Math.floor((cert.validTo.getTime() - now.getTime()) / DAY_MS);
  if (daysLeft < minDays) {
    return `Certificate expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'} (under ${minDays})`;
  }
  return null;
}

/**
 * TLS monitors: a TLS handshake with the host named in an https URL, checking that
 * the certificate is trusted, matches the name and is not about to expire.
 */
export class TlsProbe implements Probe {
  constructor(private readonly options: ProbeOptions) {}

  async run(target: CheckTarget, signal: AbortSignal): Promise<CheckOutcome> {
    const url = new URL(target.url);
    const hostname = url.hostname.replace(/^\[|\]$/g, '');
    const port = Number(url.port || 443);
    const resolved = await resolveHost(hostname, this.options);
    if ('error' in resolved) return down(resolved.error);

    const started = performance.now();
    // rejectUnauthorized: false lets the probe report why a certificate is bad instead of
    // only failing; servername sends SNI and is the name the certificate must match.
    const socket = connect({
      host: resolved.address,
      port,
      servername: hostname,
      rejectUnauthorized: false,
    });
    try {
      await Promise.race([
        new Promise<void>((resolve, reject) => {
          socket.once('secureConnect', resolve);
          socket.once('error', reject);
        }),
        onAbort(signal, () => socket.destroy()),
      ]);
      const responseTimeMs = Math.round(performance.now() - started);
      const peer = socket.getPeerCertificate();
      const validTo = new Date(peer.valid_to);
      const authorizationError = socket.authorizationError
        ? String(
            (socket.authorizationError as Error & { code?: string }).code ??
              socket.authorizationError,
          )
        : null;
      const error = certificateError(
        { authorized: socket.authorized, authorizationError, validTo },
        target.tlsMinDays ?? MONITOR_LIMITS.tlsMinDays.default,
        new Date(),
      );
      return {
        isUp: error === null,
        statusCode: null,
        responseTimeMs,
        error,
        certExpiresAt: validTo,
      };
    } finally {
      socket.destroy();
    }
  }
}
