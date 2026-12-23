import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { SnakeNamingStrategy } from 'typeorm-naming-strategies';
import { AlertOutbox } from './alerts/alert-outbox.entity.js';
import { AuditEvent } from './audit/audit-event.entity.js';
import { NotificationChannel } from './channels/notification-channel.entity.js';
import { CheckResult } from './checks/check-result.entity.js';
import { IncidentUpdate } from './incidents/incident-update.entity.js';
import { Incident } from './incidents/incident.entity.js';
import { migrations } from './migrations/index.js';
import { MaintenanceWindow } from './maintenance/maintenance-window.entity.js';
import { Monitor } from './monitors/monitor.entity.js';
import { CheckRollup } from './stats/check-rollup.entity.js';
import { Invite } from './users/invite.entity.js';
import { User } from './users/user.entity.js';

/**
 * For the TypeORM CLI only (npm run migration:generate / migration:run).
 * The app itself connects through typeOrmOptions() in database.config.ts.
 */
export default new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  namingStrategy: new SnakeNamingStrategy(),
  entities: [
    Monitor,
    CheckResult,
    Incident,
    IncidentUpdate,
    CheckRollup,
    MaintenanceWindow,
    NotificationChannel,
    AlertOutbox,
    User,
    Invite,
    AuditEvent,
  ],
  migrations,
});
