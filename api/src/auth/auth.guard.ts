import { ForbiddenException, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { Role } from '../users/roles.js';
import { atLeast } from '../users/roles.js';
import { AuthService } from './auth.service.js';
import type { AuthUser } from './auth.service.js';

declare module 'express-serve-static-core' {
  interface Request {
    /** Set by AuthGuard on routes that need a login. */
    user?: AuthUser;
  }
}

const PUBLIC_KEY = 'isPublicWrite';
/** Lets a write route through without a login (login, invite acceptance, heartbeat pings). */
export const PublicWrite = () => SetMetadata(PUBLIC_KEY, true);

const ROLE_KEY = 'minRole';
/**
 * The least role a route needs. Changes need EDITOR unless marked otherwise;
 * reads are public unless marked (for internal pages and secrets).
 */
export const MinRole = (role: Role) => SetMetadata(ROLE_KEY, role);

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Registered globally, so every route that changes data is protected by default,
 * including ones added later. Without ADMIN_PASSWORD (local development) auth is off.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    if (!this.auth.required) return true;
    const handler = context.getHandler();
    if (this.reflector.get<boolean>(PUBLIC_KEY, handler)) return true;
    const minRole =
      this.reflector.get<Role>(ROLE_KEY, handler) ??
      (READ_METHODS.has(req.method) ? null : 'EDITOR');
    if (!minRole) return true;

    const [scheme, token] = (req.headers.authorization ?? '').split(' ');
    const user = scheme === 'Bearer' && token ? await this.auth.authenticate(token) : null;
    if (!user) throw new UnauthorizedException('Log in to make changes');
    if (!atLeast(user.role, minRole)) {
      throw new ForbiddenException(`This needs the ${minRole.toLowerCase()} role or higher`);
    }
    req.user = user;
    return true;
  }
}
