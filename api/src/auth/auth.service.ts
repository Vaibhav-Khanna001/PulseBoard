import { HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 10;

/**
 * Single-admin authentication for a public deployment.
 *
 * Setting ADMIN_PASSWORD turns it on: reads stay public, and every change needs
 * a token from POST /api/auth/login. A token is "<expiry>.<HMAC of the expiry>",
 * signed with the password, so changing the password logs every session out.
 * Without ADMIN_PASSWORD (local development, CI) auth is off.
 */
@Injectable()
export class AuthService {
  private failures: number[] = [];

  constructor(private readonly config: ConfigService) {}

  get required(): boolean {
    return Boolean(this.password);
  }

  login(password: string): { token: string; expiresAt: string } {
    const now = Date.now();
    this.failures = this.failures.filter((t) => now - t < FAILURE_WINDOW_MS);
    // shortcut: one counter for the whole process, not per client IP, so an attack also
    // locks the admin out for 15 minutes; fine for a single-admin demo.
    if (this.failures.length >= MAX_FAILURES) {
      throw new HttpException(
        'Too many failed login attempts. Try again in 15 minutes.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (!this.required || !sameSecret(password, this.password)) {
      this.failures.push(now);
      throw new UnauthorizedException('Wrong password');
    }
    const expiresAt = now + TOKEN_TTL_MS;
    return {
      token: `${expiresAt}.${this.sign(expiresAt)}`,
      expiresAt: new Date(expiresAt).toISOString(),
    };
  }

  /** True when the token was signed with the current password and has not expired. */
  verify(token: string): boolean {
    const [expiry, signature] = token.split('.');
    const expiresAt = Number(expiry);
    if (!this.required || !signature || !Number.isSafeInteger(expiresAt)) return false;
    return expiresAt > Date.now() && sameSecret(signature, this.sign(expiresAt));
  }

  private get password(): string {
    return this.config.get<string>('ADMIN_PASSWORD') ?? '';
  }

  private sign(expiresAt: number): string {
    return createHmac('sha256', this.password).update(String(expiresAt)).digest('base64url');
  }
}

/** Constant-time comparison; hashing first makes both sides the same length. */
function sameSecret(a: string, b: string): boolean {
  const digest = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(digest(a), digest(b));
}
