import { IsEmail, IsOptional, IsString, MaxLength } from 'class-validator';
import type { Role } from '../../users/roles.js';

export class LoginDto {
  /** Leave out to log in as the ADMIN_EMAIL owner with ADMIN_PASSWORD. */
  @IsOptional()
  @IsEmail({ require_tld: false })
  @MaxLength(254)
  email?: string;

  @IsString()
  @MaxLength(200)
  password: string;
}

export class AuthUserDto {
  id: string;
  email: string;
  name: string;
  /** VIEWER, EDITOR or OWNER */
  role: Role;
}

export class LoginResponseDto {
  /** Send as "Authorization: Bearer <token>". */
  token: string;
  expiresAt: string;
  user: AuthUserDto;
}

export class AuthInfoDto {
  /** False when ADMIN_PASSWORD is not set: anyone can make changes. */
  required: boolean;
}
