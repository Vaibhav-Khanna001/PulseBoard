import { Baseline1797970415985 } from './1797970415985-Baseline.js';
import { MonitorTypes1797971466115 } from './1797971466115-MonitorTypes.js';
import { HourlyRollups1797972964446 } from './1797972964446-HourlyRollups.js';
import { DegradedStatus1797974202478 } from './1797974202478-DegradedStatus.js';
import { SloTargets1797974671856 } from './1797974671856-SloTargets.js';
import { IncidentUpdates1797975872002 } from './1797975872002-IncidentUpdates.js';
import { IncidentHistoryIndex1797975976474 } from './1797975976474-IncidentHistoryIndex.js';
import { MaintenanceWindows1797976182183 } from './1797976182183-MaintenanceWindows.js';
import { NotificationChannels1797977980348 } from './1797977980348-NotificationChannels.js';
import { AlertOutbox1797978459960 } from './1797978459960-AlertOutbox.js';
import { TeamsAndEmailChannels1797978772555 } from './1797978772555-TeamsAndEmailChannels.js';
import { Users1797990000000 } from './1797990000000-Users.js';
import { Invites1798010636177 } from './1798010636177-Invites.js';
import { AuditLog1798010844773 } from './1798010844773-AuditLog.js';

/** Every migration, oldest first. The app runs pending ones at start-up (database.config.ts). */
export const migrations = [
  Baseline1797970415985,
  MonitorTypes1797971466115,
  HourlyRollups1797972964446,
  DegradedStatus1797974202478,
  SloTargets1797974671856,
  IncidentUpdates1797975872002,
  IncidentHistoryIndex1797975976474,
  MaintenanceWindows1797976182183,
  NotificationChannels1797977980348,
  AlertOutbox1797978459960,
  TeamsAndEmailChannels1797978772555,
  Users1797990000000,
  Invites1798010636177,
  AuditLog1798010844773,
];
