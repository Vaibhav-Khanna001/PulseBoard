import { privateAddressOf } from '../url-guard.js';
import { down } from './probe.js';
import type { CheckOutcome, CheckTarget, Probe, ProbeOptions } from './probe.js';

const MAX_REDIRECTS = 5;
/** KEYWORD and JSON checks read at most this much of the body. */
export const MAX_BODY_BYTES = 1_000_000;
const USER_AGENT = 'PulseBoard/1.0 (uptime monitor)';

/**
 * HTTP, KEYWORD and JSON monitors: a request whose status decides "up", and for
 * KEYWORD and JSON, a look at the body as well.
 */
export class HttpProbe implements Probe {
  constructor(private readonly options: ProbeOptions) {}

  async run(target: CheckTarget, signal: AbortSignal): Promise<CheckOutcome> {
    const started = performance.now();
    const readsBody = target.type === 'KEYWORD' || target.type === 'JSON';
    let url = target.url;
    let res: Response | undefined;
    // Redirects are followed one hop at a time so every hop passes the address check.
    for (let hop = 0; !res; hop++) {
      const blocked = await this.blockedAddress(url);
      if (blocked) return down(`Blocked: ${blocked} is a private address`);

      const hopRes = await fetch(url, {
        method: readsBody ? 'GET' : target.method,
        redirect: 'manual',
        signal,
        headers: { 'user-agent': USER_AGENT },
      });
      const location = hopRes.headers.get('location');
      if (hopRes.status < 300 || hopRes.status >= 400 || !location) {
        res = hopRes;
      } else {
        // Cancelling unread bodies frees the socket at once; leaving them leaks connections.
        await hopRes.body?.cancel();
        if (hop === MAX_REDIRECTS) return down(`More than ${MAX_REDIRECTS} redirects`);
        url = new URL(location, url).href;
      }
    }

    const responseTimeMs = Math.round(performance.now() - started);
    const statusOk = target.expectedStatus
      ? res.status === target.expectedStatus
      : res.status < 400;
    let error = statusOk ? null : `HTTP ${res.status}`;
    if (statusOk && readsBody) {
      const body = await readText(res, MAX_BODY_BYTES);
      error = target.type === 'KEYWORD' ? keywordError(body, target) : jsonError(body, target);
    } else {
      await res.body?.cancel();
    }
    return { isUp: error === null, statusCode: res.status, responseTimeMs, error };
  }

  private async blockedAddress(url: string): Promise<string | null> {
    const { blockPrivateAddresses, ownOrigin } = this.options;
    if (!blockPrivateAddresses || new URL(url).origin === ownOrigin) return null;
    return privateAddressOf(url);
  }
}

function keywordError(body: string, target: CheckTarget): string | null {
  const keyword = target.keyword ?? '';
  return body.includes(keyword) ? null : `Keyword "${keyword}" not found in the response`;
}

function jsonError(body: string, target: CheckTarget): string | null {
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return 'Response is not valid JSON';
  }
  const path = target.jsonPath ?? '';
  const value = valueAtPath(data, path);
  if (value === undefined) return `${path} is missing from the response`;
  const actual = typeof value === 'string' ? value : JSON.stringify(value);
  return actual === target.jsonExpected
    ? null
    : `${path} is ${JSON.stringify(actual)}, expected ${JSON.stringify(target.jsonExpected)}`;
}

/** Follows a dotted path such as `status.indicator` or `items.0.state`; undefined if absent. */
export function valueAtPath(data: unknown, path: string): unknown {
  let current: unknown = data;
  for (const key of path.split('.')) {
    if (current === null || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

/** Reads the body as text, stopping after `limit` bytes so a huge page cannot exhaust memory. */
async function readText(res: Response, limit: number): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = value.subarray(0, limit - bytes);
    bytes += chunk.byteLength;
    text += decoder.decode(chunk, { stream: true });
    if (bytes >= limit) {
      await reader.cancel();
      break;
    }
  }
  return text + decoder.decode();
}
