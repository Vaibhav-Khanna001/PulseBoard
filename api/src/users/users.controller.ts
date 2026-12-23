import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { Audit } from '../audit/audit.interceptor.js';
import { AuditService } from '../audit/audit.service.js';
import { MinRole, PublicWrite } from '../auth/auth.guard.js';
import { AuthService } from '../auth/auth.service.js';
import { LoginResponseDto } from '../auth/dto/login.dto.js';
import {
  AcceptInviteDto,
  CreatedInviteDto,
  CreateInviteDto,
  InviteDto,
  InvitePreviewDto,
  UpdateUserDto,
  UserDto,
} from './dto/users.dto.js';
import { Invite } from './invite.entity.js';
import { User } from './user.entity.js';
import { UsersService } from './users.service.js';

@ApiTags('team')
@Controller()
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
  ) {}

  @Get('users')
  @MinRole('VIEWER')
  @ApiOkResponse({ type: [UserDto] })
  list(): Promise<UserDto[]> {
    return this.users.list();
  }

  @Patch('users/:id')
  @Audit('user.role_changed', { detail: (req) => (req.body as { role?: string }).role })
  @MinRole('OWNER')
  @ApiOkResponse({ type: UserDto })
  @ApiConflictResponse({ description: 'Would leave the team without an owner' })
  setRole(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserDto): Promise<UserDto> {
    return this.users.setRole(id, dto.role);
  }

  @Delete('users/:id')
  @Audit('user.removed', { entity: User })
  @MinRole('OWNER')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Removed; their sessions end at once' })
  @ApiConflictResponse({ description: 'Yourself, or the last owner' })
  async remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request): Promise<void> {
    await this.users.remove(id, req.user?.id);
  }

  @Get('invites')
  @MinRole('OWNER')
  @ApiOkResponse({ type: [InviteDto] })
  pending(): Promise<InviteDto[]> {
    return this.users.pendingInvites();
  }

  /** The token is in the response only here: share the link /invite/<token>. */
  @Post('invites')
  @Audit('invite.created', { detail: (req) => (req.body as { role?: string }).role })
  @MinRole('OWNER')
  @ApiCreatedResponse({ type: CreatedInviteDto })
  @ApiConflictResponse({ description: 'That email already has an account' })
  invite(@Body() dto: CreateInviteDto, @Req() req: Request): Promise<CreatedInviteDto> {
    return this.users.invite(dto, req.user?.id);
  }

  @Delete('invites/:id')
  @Audit('invite.revoked', { entity: Invite })
  @MinRole('OWNER')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Revoked' })
  async revoke(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.users.revokeInvite(id);
  }

  /** Public: the link itself is the secret. */
  @Get('invites/:token')
  @ApiOkResponse({ type: InvitePreviewDto })
  @ApiNotFoundResponse({ description: 'Used, expired, revoked or unknown' })
  preview(@Param('token') token: string): Promise<InvitePreviewDto> {
    return this.users.preview(token);
  }

  /** Creates the account and logs it in. */
  @Post('invites/:token/accept')
  @PublicWrite()
  @ApiCreatedResponse({ type: LoginResponseDto })
  @ApiNotFoundResponse({ description: 'Used, expired, revoked or unknown' })
  async accept(
    @Param('token') token: string,
    @Body() dto: AcceptInviteDto,
  ): Promise<LoginResponseDto> {
    const user = await this.users.accept(token, dto.name, dto.password);
    const session = await this.auth.login(user.email, dto.password);
    await this.audit.record({
      actor: session.user,
      action: 'invite.accepted',
      targetId: user.id,
      targetName: user.name,
      detail: user.role,
    });
    return session;
  }
}
