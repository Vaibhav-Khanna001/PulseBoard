import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import type { AuthUser } from '../auth/auth.service.js';
import { AuditEvent } from './audit-event.entity.js';

export interface AuditEntry {
  actor: AuthUser | null;
  action: string;
  targetId?: string | null;
  targetName?: string | null;
  detail?: string | null;
}

const clip = (s: string | null | undefined, n: number) => (s ? s.slice(0, n) : null);

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(@InjectRepository(AuditEvent) private readonly events: Repository<AuditEvent>) {}

  /**
   * Written after the change succeeds. shortcut: a separate statement, not the change's
   * own transaction, so a crash in between loses the entry; move into the services'
   * transactions if the log must be complete for compliance.
   */
  async record(entry: AuditEntry): Promise<void> {
    try {
      await this.events.insert({
        actorId: entry.actor?.id ?? null,
        actorName: entry.actor?.name ?? null,
        actorEmail: entry.actor?.email ?? null,
        action: entry.action,
        targetId: clip(entry.targetId, 64),
        targetName: clip(entry.targetName, 200),
        detail: clip(entry.detail, 200),
      });
    } catch (err) {
      // The change itself succeeded; never fail the request over its log entry.
      this.logger.error(`Could not record ${entry.action}: ${String(err)}`);
    }
  }

  /** Newest first; pass the last id seen as `before` for the next page. */
  list(limit: number, before?: string): Promise<AuditEvent[]> {
    return this.events.find({
      where: before ? { id: LessThan(before) } : {},
      order: { id: 'DESC' },
      take: limit,
    });
  }
}
