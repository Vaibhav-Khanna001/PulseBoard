import { randomBytes } from 'node:crypto';
import { MigrationInterface, QueryRunner } from 'typeorm';

/** How a webhook URL picked its format before channels; frozen here with the migration. */
function channelTypeOf(url: string): 'slack' | 'discord' | 'webhook' {
  const { hostname, pathname } = new URL(url);
  if (hostname === 'hooks.slack.com') return 'slack';
  if (
    (hostname === 'discord.com' || hostname === 'discordapp.com') &&
    pathname.startsWith('/api/webhooks/')
  ) {
    return 'discord';
  }
  return 'webhook';
}

const LABELS = { slack: 'Slack', discord: 'Discord', webhook: 'Webhook' } as const;

export class NotificationChannels1797977980348 implements MigrationInterface {
  name = 'NotificationChannels1797977980348';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "notification_channels" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(100) NOT NULL, "type" character varying(10) NOT NULL, "target" text NOT NULL, "signing_secret" character varying(80), "events" text array NOT NULL DEFAULT '{incident,degraded,slo}', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "chk_channels_events" CHECK ("events" <@ ARRAY['incident', 'degraded', 'slo']::text[]), CONSTRAINT "chk_channels_type" CHECK ("type" IN ('slack', 'discord', 'webhook')), CONSTRAINT "PK_3bc0cb5b60e8659f5fc859b2af0" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "monitor_channels" ("monitor_id" uuid NOT NULL, "channel_id" uuid NOT NULL, CONSTRAINT "PK_52ab32b4b2afdc32273131a8387" PRIMARY KEY ("monitor_id", "channel_id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_a2698140b291b4bc3300dd8358" ON "monitor_channels" ("monitor_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_20432d7c3288679a07063449b6" ON "monitor_channels" ("channel_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "monitor_channels" ADD CONSTRAINT "FK_a2698140b291b4bc3300dd83588" FOREIGN KEY ("monitor_id") REFERENCES "monitors"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );
    await queryRunner.query(
      `ALTER TABLE "monitor_channels" ADD CONSTRAINT "FK_20432d7c3288679a07063449b6c" FOREIGN KEY ("channel_id") REFERENCES "notification_channels"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );

    // Each webhook set on a monitor becomes a channel, linked to every monitor that used it.
    const hooks: { url: string }[] = await queryRunner.query(
      `SELECT DISTINCT webhook_url AS url FROM monitors WHERE webhook_url IS NOT NULL ORDER BY 1`,
    );
    for (const [i, { url }] of hooks.entries()) {
      const type = channelTypeOf(url);
      const [{ id }]: { id: string }[] = await queryRunner.query(
        `INSERT INTO notification_channels (name, type, target, signing_secret)
                 VALUES ($1, $2, $3, $4) RETURNING id`,
        [
          `${LABELS[type]} (migrated ${i + 1})`,
          type,
          url,
          type === 'webhook' ? `whsec_${randomBytes(32).toString('hex')}` : null,
        ],
      );
      await queryRunner.query(
        `INSERT INTO monitor_channels (monitor_id, channel_id)
                 SELECT id, $1 FROM monitors WHERE webhook_url = $2`,
        [id, url],
      );
    }
    await queryRunner.query(`ALTER TABLE "monitors" DROP COLUMN "webhook_url"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // A monitor keeps one webhook again: its oldest linked channel.
    await queryRunner.query(`ALTER TABLE "monitors" ADD "webhook_url" text`);
    await queryRunner.query(
      `UPDATE monitors m SET webhook_url = (
                SELECT c.target FROM monitor_channels mc
                  JOIN notification_channels c ON c.id = mc.channel_id
                 WHERE mc.monitor_id = m.id ORDER BY c.created_at, c.id LIMIT 1)`,
    );
    await queryRunner.query(
      `ALTER TABLE "monitor_channels" DROP CONSTRAINT "FK_20432d7c3288679a07063449b6c"`,
    );
    await queryRunner.query(
      `ALTER TABLE "monitor_channels" DROP CONSTRAINT "FK_a2698140b291b4bc3300dd83588"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_20432d7c3288679a07063449b6"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_a2698140b291b4bc3300dd8358"`);
    await queryRunner.query(`DROP TABLE "monitor_channels"`);
    await queryRunner.query(`DROP TABLE "notification_channels"`);
  }
}
