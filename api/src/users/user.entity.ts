import { Check, Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { ROLES } from './roles.js';
import type { Role } from './roles.js';

/**
 * A person who can log in. Viewers see internal pages (channels, team, audit log),
 * editors change monitors, channels and maintenance, owners also manage people.
 */
@Entity('users')
@Check('chk_users_role', `"role" IN (${ROLES.map((r) => `'${r}'`).join(', ')})`)
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Stored lower-case; the login name. */
  @Column({ type: 'varchar', length: 254, unique: true })
  email: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  /** scrypt hash (see auth/password.ts). Never selected unless asked for. */
  @Column({ type: 'text', select: false })
  passwordHash: string;

  @Column({ type: 'varchar', length: 6 })
  role: Role;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  lastLoginAt: Date | null;
}
