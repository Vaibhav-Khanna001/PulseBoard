import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { PublicWrite } from './admin.guard.js';
import { AuthService } from './auth.service.js';
import { AuthInfoDto, LoginDto, LoginResponseDto } from './dto/login.dto.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** Tells the UI whether it must ask for the admin password before changes. */
  @Get()
  info(): AuthInfoDto {
    return { required: this.auth.required };
  }

  /** Exchanges the admin password for a token valid for 12 hours. */
  @Post('login')
  @PublicWrite()
  @HttpCode(200)
  @ApiOkResponse({ type: LoginResponseDto })
  @ApiUnauthorizedResponse({ description: 'Wrong password, or auth is not enabled' })
  @ApiTooManyRequestsResponse({ description: '10 failed attempts in 15 minutes' })
  login(@Body() body: LoginDto): LoginResponseDto {
    return this.auth.login(body.password);
  }
}
