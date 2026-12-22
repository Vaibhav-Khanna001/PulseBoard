import { isFQDN, isURL } from 'class-validator';
import { parseHostPort } from '../checks/probes/tcp.probe.js';
import type { Monitor } from './monitor.entity.js';
import { MONITOR_LIMITS } from './monitor.types.js';

export type MonitorConfig = Pick<
  Monitor,
  | 'type'
  | 'url'
  | 'keyword'
  | 'jsonPath'
  | 'jsonExpected'
  | 'dnsRecordType'
  | 'tlsMinDays'
  | 'timeoutMs'
  | 'degradedThresholdMs'
>;

// require_tld: false lets http://localhost URLs through (the demo monitors use them).
const HTTP_URL = { require_tld: false, require_protocol: true, protocols: ['http', 'https'] };
const HTTPS_URL = { ...HTTP_URL, protocols: ['https'] };
const DOTTED_PATH = /^[^.\s]+(\.[^.\s]+)*$/;

/**
 * Cross-field rules for a monitor, checked on the merged result of a create or an
 * update (a PATCH that changes only `url` of a TCP monitor must be read as TCP).
 * The DTOs check each field's shape; this checks that the fields fit the type.
 */
export function monitorConfigErrors(m: MonitorConfig): string[] {
  const errors: string[] = [];
  const url = m.url ?? '';
  switch (m.type) {
    case 'HTTP':
    case 'KEYWORD':
    case 'JSON':
      if (!isURL(url, HTTP_URL)) errors.push('url must be a URL address');
      break;
    case 'TLS':
      if (!isURL(url, HTTPS_URL)) errors.push('url must be an https URL for TLS monitors');
      break;
    case 'TCP':
      if (!parseHostPort(url)) {
        errors.push('url must be host:port for TCP monitors, e.g. db.example.com:5432');
      }
      break;
    case 'DNS':
      if (!isFQDN(url, { require_tld: false })) {
        errors.push('url must be a hostname for DNS monitors, e.g. example.com');
      }
      break;
    case 'HEARTBEAT':
      break; // pushed by the job; there is no target to validate
  }
  if (m.type === 'KEYWORD' && !m.keyword?.trim())
    errors.push('keyword is required for KEYWORD monitors');
  if (m.type === 'JSON') {
    if (!m.jsonPath || !DOTTED_PATH.test(m.jsonPath)) {
      errors.push('jsonPath must be a dotted path such as status.indicator');
    }
    if (m.jsonExpected === null || m.jsonExpected === undefined) {
      errors.push('jsonExpected is required for JSON monitors');
    }
  }
  // A check is cut off at the timeout, so a threshold at or above it could never trigger.
  const timeoutMs = m.timeoutMs ?? MONITOR_LIMITS.timeoutMs.default; // unset until the DB default applies
  if (m.degradedThresholdMs != null && m.degradedThresholdMs >= timeoutMs) {
    errors.push('degradedThresholdMs must be below timeoutMs');
  }
  return errors;
}

/** Fills the defaults a type needs, before validation and saving. */
export function applyTypeDefaults(m: Monitor): void {
  if (m.type === 'HEARTBEAT') m.url = '';
  if (m.type === 'DNS') m.dnsRecordType ??= 'A';
  if (m.type === 'TLS') m.tlsMinDays ??= MONITOR_LIMITS.tlsMinDays.default;
}
