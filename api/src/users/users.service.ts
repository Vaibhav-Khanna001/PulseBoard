import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomBytes } from 'node:crypto';
import { DataSource, IsNull, MoreThan, Repository } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { hashPassword } from '../auth/password.js';
import type {
  CreatedInviteDto,
  CreateInviteDto,
  InviteDto,
  InvitePreviewDto,
  UserDto,
} from './dto/users.dto.js';
import { Invite } from './invite.entity.js';
import type { Role } from './roles.js';
import { User } from './user.entity.js';

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

@Injectable()
export class UsersService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Invite) private readonly invites: Repository<Invite>,
  ) {}

  list(): Promise<UserDto[]> {
    return this.users.find({ order: { createdAt: 'ASC' } });
  }

  /** Changes a role, refusing to leave the team without an owner. */
  async setRole(id: string, role: Role): Promise<UserDto> {
    return this.dataSource.transaction(async (em) => {
      const user = await this.lockOwnersAndFind(em, id);
      if (user.role === 'OWNER' && role !== 'OWNER') await this.assertAnotherOwner(em);
      await em.update(User, id, { role });
      user.role = role;
      return user;
    });
  }

  async remove(id: string, actorId: string | undefined): Promise<UserDto> {
    if (id === actorId) throw new ConflictException('You cannot remove yourself');
    return this.dataSource.transaction(async (em) => {
      const user = await this.lockOwnersAndFind(em, id);
      if (user.role === 'OWNER') await this.assertAnotherOwner(em);
      await em.delete(User, id);
      return user;
    });
  }

  async invite(dto: CreateInviteDto, invitedById: string | undefined): Promise<CreatedInviteDto> {
    const email = dto.email.trim().toLowerCase();
    if (await this.users.existsBy({ email })) {
      throw new ConflictException(`${email} already has an account`);
    }
    const token = randomBytes(32).toString('base64url');
    const invite = await this.dataSource.transaction(async (em) => {
      // A new invite replaces any pending one for the same address.
      await em.delete(Invite, { email, acceptedAt: IsNull() });
      return em.save(
        em.create(Invite, {
          email,
          role: dto.role,
          tokenHash: hashToken(token),
          invitedById: invitedById ?? null,
          expiresAt: new Date(Date.now() + INVITE_TTL_MS),
        }),
      );
    });
    const invitedBy = invitedById ? await this.users.findOneBy({ id: invitedById }) : null;
    invite.invitedBy = invitedBy;
    return Object.assign(toInviteDto(invite), { token });
  }

  async pendingInvites(): Promise<InviteDto[]> {
    const rows = await this.invites.find({
      where: { acceptedAt: IsNull(), expiresAt: MoreThan(new Date()) },
      relations: { invitedBy: true },
      order: { createdAt: 'DESC' },
    });
    return rows.map(toInviteDto);
  }

  async revokeInvite(id: string): Promise<InviteDto> {
    const invite = await this.invites.findOne({ where: { id }, relations: { invitedBy: true } });
    if (!invite) throw new NotFoundException('Invite not found');
    await this.invites.delete(id);
    return toInviteDto(invite);
  }

  /** What the invite link page shows; 404 once used, expired or revoked. */
  async preview(token: string): Promise<InvitePreviewDto> {
    const invite = await this.invites.findOneBy({
      tokenHash: hashToken(token),
      acceptedAt: IsNull(),
      expiresAt: MoreThan(new Date()),
    });
    if (!invite) throw new NotFoundException('This invite link is invalid or has expired');
    return { email: invite.email, role: invite.role, expiresAt: invite.expiresAt };
  }

  /** Creates the account and uses up the invite, in one transaction. */
  async accept(token: string, name: string, password: string): Promise<User> {
    const passwordHash = await hashPassword(password);
    return this.dataSource.transaction(async (em) => {
      // The row lock makes two concurrent acceptances of one link create one account.
      const invite = await em.findOne(Invite, {
        where: {
          tokenHash: hashToken(token),
          acceptedAt: IsNull(),
          expiresAt: MoreThan(new Date()),
        },
        lock: { mode: 'pessimistic_write' },
      });
      if (!invite) throw new NotFoundException('This invite link is invalid or has expired');
      if (await em.existsBy(User, { email: invite.email })) {
        throw new ConflictException(`${invite.email} already has an account`);
      }
      await em.update(Invite, invite.id, { acceptedAt: new Date() });
      return em.save(
        em.create(User, {
          email: invite.email,
          name: name.trim(),
          role: invite.role,
          passwordHash,
        }),
      );
    });
  }

  /** Locks every owner row, so two owners cannot demote each other at the same moment. */
  private async lockOwnersAndFind(em: EntityManager, id: string): Promise<User> {
    await em.query(`SELECT id FROM users WHERE role = 'OWNER' FOR UPDATE`);
    const user = await em.findOneBy(User, { id });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  private async assertAnotherOwner(em: EntityManager): Promise<void> {
    if ((await em.countBy(User, { role: 'OWNER' })) < 2) {
      throw new ConflictException('The team needs at least one owner');
    }
  }
}

function toInviteDto(i: Invite): InviteDto {
  return {
    id: i.id,
    email: i.email,
    role: i.role,
    expiresAt: i.expiresAt,
    createdAt: i.createdAt,
    invitedBy: i.invitedBy?.name ?? null,
  };
}
