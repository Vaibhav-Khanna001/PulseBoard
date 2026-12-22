import { Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AuthService } from './auth.service.js';

const PUBLIC_KEY = 'isPublicWrite';

/** Lets a write route through without a token (login, heartbeat pings). */
export const PublicWrite = () => SetMetadata(PUBLIC_KEY, true);

const ADMIN_ONLY_KEY = 'isAdminOnly';
/** Requires the admin token even for a read: for responses that contain a secret. */
export const AdminOnly = () => SetMetadata(ADMIN_ONLY_KEY, true);

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Registered globally, so every route that changes data is protected by default,
 * including ones added later. Reads are public unless marked @AdminOnly().
 */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly reflector: Reflector,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (!this.auth.required) return true;
    const adminOnly = this.reflector.get<boolean>(ADMIN_ONLY_KEY, context.getHandler());
    if (READ_METHODS.has(req.method) && !adminOnly) return true;
    if (this.reflector.get<boolean>(PUBLIC_KEY, context.getHandler())) return true;

    const [scheme, token] = (req.headers.authorization ?? '').split(' ');
    if (scheme === 'Bearer' && token && this.auth.verify(token)) return true;
    throw new UnauthorizedException('Log in as admin to make changes');
  }
}
