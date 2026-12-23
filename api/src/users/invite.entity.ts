import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { ROLES } from './roles.js';
import type { Role } from './roles.js';
import { User } from './user.entity.js';

/** A single-use link that lets one person create an account with a given role. */
@Entity('invites')
@Check('chk_invites_role', `"role" IN (${ROLES.map((r) => `'${r}'`).join(', ')})`)
export class Invite {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 254 })
  email: string;

  @Column({ type: 'varchar', length: 6 })
  role: Role;

  /** SHA-256 of the link's token: the token itself is shown once and never stored. */
  @Index('uq_invites_token_hash', { unique: true })
  @Column({ type: 'varchar', length: 64, select: false })
  tokenHash: string;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  invitedBy: User | null;

  @Column({ type: 'uuid', nullable: true })
  invitedById: string | null;

  @Column({ type: 'timestamptz' })
  expiresAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  acceptedAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
