import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import type { OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { isUUID } from 'class-validator';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { Repository } from 'typeorm';
import { appRole } from '../app-role.js';
import type { Role } from '../users/roles.js';
import { User } from '../users/user.entity.js';
import { hashPassword, verifyPassword } from './password.js';

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 10;
export const DEFAULT_ADMIN_EMAIL = 'admin@pulseboard.local';

/** The logged-in user, as the guard attaches it to the request. */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

/**
 * User accounts for a public deployment.
 *
 * ADMIN_PASSWORD turns auth on and also defines a break-glass owner: at start-up the
 * ADMIN_EMAIL account (default admin@pulseboard.local) is made an OWNER with that
 * password, so the deployment can always be recovered from its environment.
 *
 * A token is "<userId>.<expiry>.<HMAC>". The HMAC key mixes ADMIN_PASSWORD with the
 * user's password hash, so changing either logs those sessions out, and a removed
 * user's tokens stop working because the user is looked up on every protected request.
 */
@Injectable()
export class AuthService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AuthService.name);
  private readonly failures = new Map<string, number[]>();
  private dummyHash?: Promise<string>;

  constructor(
    private readonly config: ConfigService,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  get required(): boolean {
    return Boolean(this.secret);
  }

  get adminEmail(): string {
    return (this.config.get<string>('ADMIN_EMAIL') || DEFAULT_ADMIN_EMAIL).trim().toLowerCase();
  }

  async onApplicationBootstrap(): Promise<void> {
    if (this.required && appRole() !== 'worker') await this.ensureOwner();
  }

  /** Makes the ADMIN_EMAIL account an OWNER whose password is ADMIN_PASSWORD. */
  async ensureOwner(): Promise<void> {
    const email = this.adminEmail;
    const existing = await this.withHash({ email });
    if (!existing) {
      // ON CONFLICT: several API replicas may start at once.
      await this.users
        .createQueryBuilder()
        .insert()
        .values({
          email,
          name: 'Admin',
          role: 'OWNER',
          passwordHash: await hashPassword(this.secret),
        })
        .orIgnore()
        .execute();
      this.logger.log(`Created the owner account ${email}`);
      return;
    }
    const passwordMatches = await verifyPassword(this.secret, existing.passwordHash);
    if (passwordMatches && existing.role === 'OWNER') return;
    await this.users.update(existing.id, {
      role: 'OWNER',
      ...(passwordMatches ? {} : { passwordHash: await hashPassword(this.secret) }),
    });
    this.logger.warn(`Reset ${email} to OWNER with ADMIN_PASSWORD`);
  }

  /** Without an email, logs in as the ADMIN_EMAIL owner (the single-password login of v1). */
  async login(
    emailInput: string | undefined,
    password: string,
  ): Promise<{ token: string; expiresAt: string; user: AuthUser }> {
    const email = (emailInput ?? this.adminEmail).trim().toLowerCase();
    const now = Date.now();
    const recent = (this.failures.get(email) ?? []).filter((t) => now - t < FAILURE_WINDOW_MS);
    // shortcut: counted per account in memory, so each API replica counts on its own;
    // the per-client rate limit still applies. Move to the database if replicas multiply.
    if (recent.length >= MAX_FAILURES) {
      throw new HttpException(
        'Too many failed login attempts. Try again in 15 minutes.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const user = this.required ? await this.withHash({ email }) : null;
    // Hash something even for an unknown email, so the response time does not reveal which exist.
    const valid = await verifyPassword(password, user?.passwordHash ?? (await this.dummy()));
    if (!user || !valid) {
      this.failures.set(email, [...recent, now]);
      throw new UnauthorizedException('Wrong email or password');
    }
    this.failures.delete(email);
    await this.users.update(user.id, { lastLoginAt: new Date(now) });
    const expiresAt = now + TOKEN_TTL_MS;
    return {
      token: `${user.id}.${expiresAt}.${this.sign(user, expiresAt)}`,
      expiresAt: new Date(expiresAt).toISOString(),
      user: toAuthUser(user),
    };
  }

  /** The token's user, or null for a token that is malformed, expired, tampered or revoked. */
  async authenticate(token: string): Promise<AuthUser | null> {
    const [id, expiry, signature] = token.split('.');
    const expiresAt = Number(expiry);
    if (!this.required || !signature || !isUUID(id) || !Number.isSafeInteger(expiresAt))
      return null;
    if (expiresAt <= Date.now()) return null;
    const user = await this.withHash({ id });
    if (!user || !sameSecret(signature, this.sign(user, expiresAt))) return null;
    return toAuthUser(user);
  }

  private get secret(): string {
    return this.config.get<string>('ADMIN_PASSWORD') ?? '';
  }

  private withHash(where: { id: string } | { email: string }): Promise<User | null> {
    return this.users.findOne({
      where,
      select: { id: true, email: true, name: true, role: true, passwordHash: true },
    });
  }

  private dummy(): Promise<string> {
    this.dummyHash ??= hashPassword('not a real password');
    return this.dummyHash;
  }

  private sign(user: Pick<User, 'id' | 'passwordHash'>, expiresAt: number): string {
    return createHmac('sha256', `${this.secret}\0${user.passwordHash}`)
      .update(`${user.id}.${expiresAt}`)
      .digest('base64url');
  }
}

function toAuthUser(u: User): AuthUser {
  return { id: u.id, email: u.email, name: u.name, role: u.role };
}

/** Constant-time comparison; hashing first makes both sides the same length. */
function sameSecret(a: string, b: string): boolean {
  const digest = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(digest(a), digest(b));
}
