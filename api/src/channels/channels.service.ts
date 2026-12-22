import { randomBytes } from 'node:crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { isEmail, isURL } from 'class-validator';
import { DataSource, In, Repository } from 'typeorm';
import type { EntityManager } from 'typeorm';
import type { ChannelType } from '../alerts/alert-message.js';
import { AlertsService } from '../alerts/alerts.service.js';
import type { ChannelDto, CreatedChannelDto } from './dto/channel.dto.js';
import { CreateChannelDto } from './dto/create-channel.dto.js';
import { ALERT_EVENT_GROUPS, NotificationChannel } from './notification-channel.entity.js';

/** Slack and Discord accept only their own payloads, so their URLs are checked up front. */
const EXPECTED_HOSTS: Partial<Record<ChannelType, { hosts: string[]; example: string }>> = {
  slack: { hosts: ['hooks.slack.com'], example: 'https://hooks.slack.com/…' },
  discord: {
    hosts: ['discord.com', 'discordapp.com'],
    example: 'https://discord.com/api/webhooks/…',
  },
};

/** Where a channel points, without the secret part: the webhook's host, or a masked address. */
export function targetHint(channel: Pick<NotificationChannel, 'type' | 'target'>): string {
  if (channel.type === 'email') {
    const [user, domain] = channel.target.split('@');
    return `${user.slice(0, 1)}•••@${domain}`;
  }
  return new URL(channel.target).hostname;
}

/** Problems with a channel's target, as readable messages; empty when it is fine. */
export function channelTargetErrors(type: ChannelType, target: string): string[] {
  if (type === 'email') return isEmail(target) ? [] : ['target must be an email address'];
  if (
    !isURL(target, { require_tld: false, require_protocol: true, protocols: ['http', 'https'] })
  ) {
    return ['target must be an http(s) URL'];
  }
  const expected = EXPECTED_HOSTS[type];
  if (expected && !expected.hosts.includes(new URL(target).hostname)) {
    return [`A ${type} channel needs a ${expected.example} URL`];
  }
  return [];
}

@Injectable()
export class ChannelsService {
  constructor(
    @InjectRepository(NotificationChannel)
    private readonly channels: Repository<NotificationChannel>,
    private readonly dataSource: DataSource,
    private readonly alerts: AlertsService,
  ) {}

  async list(): Promise<ChannelDto[]> {
    const channels = await this.channels.find({ order: { createdAt: 'ASC', name: 'ASC' } });
    const counts: { channelId: string; count: number }[] = await this.dataSource.query(
      `SELECT channel_id AS "channelId", count(*)::int AS count FROM monitor_channels GROUP BY channel_id`,
    );
    const byId = new Map(counts.map((c) => [c.channelId, c.count]));
    return channels.map((c) => toDto(c, byId.get(c.id) ?? 0));
  }

  async create(dto: CreateChannelDto): Promise<CreatedChannelDto> {
    const errors = channelTargetErrors(dto.type, dto.target);
    if (dto.type === 'email' && !this.alerts.emailEnabled) {
      errors.push('Email channels need RESEND_API_KEY set on the server');
    }
    if (errors.length > 0) throw new BadRequestException(errors);
    const channel = await this.channels.save(
      this.channels.create({
        ...dto,
        events: dto.events ?? [...ALERT_EVENT_GROUPS],
        signingSecret: dto.type === 'webhook' ? `whsec_${randomBytes(32).toString('hex')}` : null,
      }),
    );
    return { ...toDto(channel, 0), signingSecret: channel.signingSecret };
  }

  async findOne(id: string): Promise<NotificationChannel> {
    const channel = await this.channels.findOneBy({ id });
    if (!channel) throw new NotFoundException('Channel not found');
    return channel;
  }

  /** Deleting a channel unlinks it from its monitors (ON DELETE CASCADE). */
  async remove(id: string): Promise<void> {
    const { affected } = await this.channels.delete({ id });
    if (!affected) throw new NotFoundException('Channel not found');
  }

  /** The channels for a monitor's channelIds, or 400 if any is unknown. */
  static async resolve(em: EntityManager, ids: string[]): Promise<NotificationChannel[]> {
    if (ids.length === 0) return [];
    const found = await em.findBy(NotificationChannel, { id: In(ids) });
    if (found.length !== ids.length) {
      throw new BadRequestException('channelIds contains an unknown channel');
    }
    return found;
  }
}

function toDto(c: NotificationChannel, monitorCount: number): ChannelDto {
  return {
    id: c.id,
    name: c.name,
    type: c.type,
    targetHint: targetHint(c),
    events: c.events,
    monitorCount,
    createdAt: c.createdAt,
  };
}
