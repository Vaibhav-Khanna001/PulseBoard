import { IsEmail, IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import { ROLES } from '../roles.js';
import type { Role } from '../roles.js';

export class UserDto {
  id: string;
  email: string;
  name: string;
  /** VIEWER, EDITOR or OWNER */
  role: Role;
  createdAt: Date;
  lastLoginAt: Date | null;
}

export class UpdateUserDto {
  @IsIn(ROLES)
  role: Role;
}

export class CreateInviteDto {
  @IsEmail({ require_tld: false })
  @MaxLength(254)
  email: string;

  @IsIn(ROLES)
  role: Role;
}

export class InviteDto {
  id: string;
  email: string;
  role: Role;
  expiresAt: Date;
  createdAt: Date;
  /** Name of the owner who sent it; null once they are removed. */
  invitedBy: string | null;
}

export class CreatedInviteDto extends InviteDto {
  /** Shown once. The invite link is /invite/<token>. */
  token: string;
}

/** What an invite link shows before it is accepted. */
export class InvitePreviewDto {
  email: string;
  role: Role;
  expiresAt: Date;
}

export class AcceptInviteDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name: string;

  @IsString()
  @MinLength(10)
  @MaxLength(200)
  password: string;
}
