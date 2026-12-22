import { connect } from 'node:net';
import { down, onAbort, resolveHost } from './probe.js';
import type { CheckOutcome, CheckTarget, Probe, ProbeOptions } from './probe.js';

/** Splits `host:port` or `[ipv6]:port`. Returns null when the target is malformed. */
export function parseHostPort(target: string): { host: string; port: number } | null {
  const match = /^(\[[0-9a-fA-F:.]+\]|[^\s:[\]]+):(\d{1,5})$/.exec(target.trim());
  if (!match) return null;
  const port = Number(match[2]);
  return port >= 1 && port <= 65535 ? { host: match[1], port } : null;
}

/** TCP monitors: up when the port accepts a connection. Nothing is sent. */
export class TcpProbe implements Probe {
  constructor(private readonly options: ProbeOptions) {}

  async run(target: CheckTarget, signal: AbortSignal): Promise<CheckOutcome> {
    const parsed = parseHostPort(target.url);
    if (!parsed) return down('Target must be host:port');
    const resolved = await resolveHost(parsed.host, this.options);
    if ('error' in resolved) return down(resolved.error);

    const started = performance.now();
    const socket = connect({ host: resolved.address, port: parsed.port });
    try {
      await Promise.race([
        new Promise<void>((resolve, reject) => {
          socket.once('connect', resolve);
          socket.once('error', reject);
        }),
        onAbort(signal, () => socket.destroy()),
      ]);
      return {
        isUp: true,
        statusCode: null,
        responseTimeMs: Math.round(performance.now() - started),
        error: null,
      };
    } finally {
      socket.destroy();
    }
  }
}
