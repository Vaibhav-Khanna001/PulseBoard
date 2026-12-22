import { randomBytes } from 'node:crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { isURL } from 'class-validator';
import { DataSource, In, Repository } from 'typeorm';
import type { EntityManager } from 'typeorm';
import type { ChannelType } from '../alerts/alert-message.js';
import type { DeliveryTarget } from '../alerts/alerts.service.js';
import type { ChannelDto, CreatedChannelDto } from './dto/channel.dto.js';
import { CreateChannelDto } from './dto/create-channel.dto.js';
import { ALERT_EVENT_GROUPS, NotificationChannel } from './notification-channel.entity.js';
import type { AlertEventGroup } from './notification-channel.entity.js';

/** Slack and Discord accept only their own payloads, so their URLs are checked up front. */
const EXPECTED_HOSTS: Partial<Record<ChannelType, { hosts: string[]; example: string }>> = {
  slack: { hosts: ['hooks.slack.com'], example: 'https://hooks.slack.com/…' },
  discord: {
    hosts: ['discord.com', 'discordapp.com'],
    example: 'https://discord.com/api/webhooks/…',
  },
};

/** Where a channel points, without the secret part: the webhook's host. */
export function targetHint(channel: Pick<NotificationChannel, 'target'>): string {
  return new URL(channel.target).hostname;
}

/** Problems with a channel's target, as readable messages; empty when it is fine. */
export function channelTargetErrors(type: ChannelType, target: string): string[] {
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

  /** A monitor's channels that subscribe to this kind of alert. */
  static targetsFor(
    em: EntityManager,
    monitorId: string,
    group: AlertEventGroup,
  ): Promise<DeliveryTarget[]> {
    return em.query(
      `SELECT c.type, c.target
         FROM monitor_channels mc
         JOIN notification_channels c ON c.id = mc.channel_id
        WHERE mc.monitor_id = $1 AND $2 = ANY (c.events)`,
      [monitorId, group],
    );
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
