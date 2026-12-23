import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { MinRole, PublicWrite } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { AuthInfoDto, AuthUserDto, LoginDto, LoginResponseDto } from './dto/login.dto.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** Tells the UI whether it must ask for a login before changes. */
  @Get()
  info(): AuthInfoDto {
    return { required: this.auth.required };
  }

  /** Exchanges an email and password for a token valid for 12 hours. */
  @Post('login')
  @PublicWrite()
  @HttpCode(200)
  @ApiOkResponse({ type: LoginResponseDto })
  @ApiUnauthorizedResponse({ description: 'Wrong email or password, or auth is not enabled' })
  @ApiTooManyRequestsResponse({ description: '10 failed attempts for one account in 15 minutes' })
  login(@Body() body: LoginDto): Promise<LoginResponseDto> {
    return this.auth.login(body.email, body.password);
  }

  /** The logged-in user and their role. */
  @Get('me')
  @MinRole('VIEWER')
  @ApiOkResponse({ type: AuthUserDto })
  @ApiUnauthorizedResponse({ description: 'Not logged in' })
  me(@Req() req: Request): AuthUserDto {
    return req.user!;
  }
}
