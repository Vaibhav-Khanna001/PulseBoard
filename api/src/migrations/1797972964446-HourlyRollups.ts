import { MigrationInterface, QueryRunner } from 'typeorm';

export class HourlyRollups1797972964446 implements MigrationInterface {
  name = 'HourlyRollups1797972964446';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "check_rollups_hourly" ("monitor_id" uuid NOT NULL, "hour" TIMESTAMP WITH TIME ZONE NOT NULL, "checks" integer NOT NULL, "up_checks" integer NOT NULL, "latency_sum_ms" bigint NOT NULL, "latency_count" integer NOT NULL, "latency_histogram" integer array NOT NULL, CONSTRAINT "PK_c8ae3b8984ca7c3e36fd4971f0a" PRIMARY KEY ("monitor_id", "hour"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "check_rollups_hourly" ADD CONSTRAINT "FK_944a3162f11c5d34d2fc4e56759" FOREIGN KEY ("monitor_id") REFERENCES "monitors"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "check_rollups_hourly" DROP CONSTRAINT "FK_944a3162f11c5d34d2fc4e56759"`,
    );
    await queryRunner.query(`DROP TABLE "check_rollups_hourly"`);
  }
}
