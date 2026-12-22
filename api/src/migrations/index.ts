import { Baseline1797970415985 } from './1797970415985-Baseline.js';
import { MonitorTypes1797971466115 } from './1797971466115-MonitorTypes.js';

/** Every migration, oldest first. The app runs pending ones at start-up (database.config.ts). */
export const migrations = [Baseline1797970415985, MonitorTypes1797971466115];
