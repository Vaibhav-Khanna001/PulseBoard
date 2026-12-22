import { IsString, MaxLength } from 'class-validator';

export class LoginDto {
  @IsString()
  @MaxLength(200)
  password: string;
}

export class LoginResponseDto {
  /** Send as "Authorization: Bearer <token>" on requests that change data. */
  token: string;
  expiresAt: string;
}

export class AuthInfoDto {
  /** False when ADMIN_PASSWORD is not set: anyone can make changes. */
  required: boolean;
}
