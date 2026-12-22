import { Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AuthService } from './auth.service.js';

const PUBLIC_KEY = 'isPublicWrite';

/** Lets a write route through without a token (only the login route needs this). */
export const PublicWrite = () => SetMetadata(PUBLIC_KEY, true);

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Registered globally, so every route that changes data is protected by default,
 * including ones added later. Reads are always public.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly reflector: Reflector,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (READ_METHODS.has(req.method) || !this.auth.required) return true;
    if (this.reflector.get<boolean>(PUBLIC_KEY, context.getHandler())) return true;

    const [scheme, token] = (req.headers.authorization ?? '').split(' ');
    if (scheme === 'Bearer' && token && this.auth.verify(token)) return true;
    throw new UnauthorizedException('Log in as admin to make changes');
  }
}
