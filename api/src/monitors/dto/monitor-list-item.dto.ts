import { Monitor } from '../monitor.entity.js';

/** A monitor as listed on the dashboard, with its recent health. */
export class MonitorListItemDto extends Monitor {
  /** Share of successful checks in the last 24 hours, 0–100; null before the first check. */
  uptime24h: number | null;
  /** Results of the latest checks (up to 30), oldest first. */
  recent: boolean[];
}
