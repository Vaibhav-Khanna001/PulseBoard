import { Injectable, SetMetadata } from '@nestjs/common';
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { isUUID } from 'class-validator';
import type { Request } from 'express';
import { concatMap, from, switchMap } from 'rxjs';
import type { Observable } from 'rxjs';
import { DataSource } from 'typeorm';
import type { EntityTarget, ObjectLiteral } from 'typeorm';
import { AuditService } from './audit.service.js';

interface AuditSpec {
  action: string | ((req: Request) => string);
  /** For deletes, which return nothing: the target's name is read before it is gone. */
  entity?: EntityTarget<ObjectLiteral>;
  /** The route parameter holding the target's id (default `id`). */
  param?: string;
  detail?: (req: Request) => string | undefined;
}

const AUDIT_KEY = 'audit';
/** Records a successful call of this route in the audit log. */
export const Audit = (action: AuditSpec['action'], options: Omit<AuditSpec, 'action'> = {}) =>
  SetMetadata(AUDIT_KEY, { action, ...options });

/** The response's or entity's display name, whichever field it has. */
function label(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const name = v.name ?? v.title ?? v.email;
  return typeof name === 'string' ? name : null;
}

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly audit: AuditService,
    private readonly dataSource: DataSource,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const spec = this.reflector.get<AuditSpec | undefined>(AUDIT_KEY, context.getHandler());
    if (!spec) return next.handle();
    const req = context.switchToHttp().getRequest<Request>();
    const raw = req.params[spec.param ?? 'id'];
    const id = typeof raw === 'string' ? raw : undefined;
    // Interceptors run before validation pipes, so only look up a well-formed id.
    const before =
      spec.entity && isUUID(id)
        ? this.dataSource.getRepository(spec.entity).findOneBy({ id })
        : Promise.resolve(null);

    return from(before).pipe(
      switchMap((previous) =>
        next.handle().pipe(
          concatMap(async (body: unknown) => {
            const bodyId = (body as { id?: unknown } | null)?.id;
            await this.audit.record({
              actor: req.user ?? null,
              action: typeof spec.action === 'function' ? spec.action(req) : spec.action,
              targetId: typeof bodyId === 'string' ? bodyId : (id ?? null),
              targetName: label(body) ?? label(previous),
              detail: spec.detail?.(req),
            });
            return body;
          }),
        ),
      ),
    );
  }
}
