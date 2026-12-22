import { MigrationInterface, QueryRunner } from 'typeorm';

export class AlertOutbox1797978459960 implements MigrationInterface {
  name = 'AlertOutbox1797978459960';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "alert_outbox" ("id" BIGSERIAL NOT NULL, "channel_id" uuid NOT NULL, "event" jsonb NOT NULL, "attempts" integer NOT NULL DEFAULT '0', "next_attempt_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "delivered_at" TIMESTAMP WITH TIME ZONE, "failed_at" TIMESTAMP WITH TIME ZONE, "status_code" integer, "last_error" text, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_45bd42e9dcaa37031b8373e2bdf" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_alert_outbox_due" ON "alert_outbox" ("next_attempt_at") WHERE "delivered_at" IS NULL AND "failed_at" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "alert_outbox" ADD CONSTRAINT "FK_c554e14d3aa2f9e8030b68b9bf0" FOREIGN KEY ("channel_id") REFERENCES "notification_channels"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "alert_outbox" DROP CONSTRAINT "FK_c554e14d3aa2f9e8030b68b9bf0"`,
    );
    await queryRunner.query(`DROP INDEX "public"."idx_alert_outbox_due"`);
    await queryRunner.query(`DROP TABLE "alert_outbox"`);
  }
}
