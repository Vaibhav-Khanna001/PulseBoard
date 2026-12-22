import { MigrationInterface, QueryRunner } from 'typeorm';

/** Allows Microsoft Teams and email channels. (TypeORM does not diff CHECK bodies.) */
export class TeamsAndEmailChannels1797978772555 implements MigrationInterface {
  name = 'TeamsAndEmailChannels1797978772555';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "notification_channels" DROP CONSTRAINT "chk_channels_type"`,
    );
    await queryRunner.query(
      `ALTER TABLE "notification_channels" ADD CONSTRAINT "chk_channels_type" CHECK ("type" IN ('slack', 'discord', 'teams', 'webhook', 'email'))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Channels of the new types have nowhere to go back to.
    await queryRunner.query(
      `DELETE FROM "notification_channels" WHERE "type" IN ('teams', 'email')`,
    );
    await queryRunner.query(
      `ALTER TABLE "notification_channels" DROP CONSTRAINT "chk_channels_type"`,
    );
    await queryRunner.query(
      `ALTER TABLE "notification_channels" ADD CONSTRAINT "chk_channels_type" CHECK ("type" IN ('slack', 'discord', 'webhook'))`,
    );
  }
}
