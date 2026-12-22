import { MigrationInterface, QueryRunner } from 'typeorm';

export class DegradedStatus1797974202478 implements MigrationInterface {
  name = 'DegradedStatus1797974202478';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "monitors" ADD "degraded_threshold_ms" integer`);
    await queryRunner.query(
      `ALTER TABLE "monitors" ADD "consecutive_slow" integer NOT NULL DEFAULT '0'`,
    );
    await queryRunner.query(`ALTER TYPE "public"."monitor_status" RENAME TO "monitor_status_old"`);
    await queryRunner.query(
      `CREATE TYPE "public"."monitor_status" AS ENUM('PENDING', 'UP', 'DEGRADED', 'DOWN', 'PAUSED')`,
    );
    await queryRunner.query(`ALTER TABLE "monitors" ALTER COLUMN "status" DROP DEFAULT`);
    await queryRunner.query(
      `ALTER TABLE "monitors" ALTER COLUMN "status" TYPE "public"."monitor_status" USING "status"::"text"::"public"."monitor_status"`,
    );
    await queryRunner.query(`ALTER TABLE "monitors" ALTER COLUMN "status" SET DEFAULT 'PENDING'`);
    await queryRunner.query(`DROP TYPE "public"."monitor_status_old"`);
    await queryRunner.query(
      `ALTER TABLE "monitors" ADD CONSTRAINT "chk_monitors_degraded" CHECK ("degraded_threshold_ms" BETWEEN 50 AND 30000)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "monitors" DROP CONSTRAINT "chk_monitors_degraded"`);
    // The old type has no DEGRADED: those monitors are still answering, so they go back to UP.
    await queryRunner.query(`UPDATE "monitors" SET "status" = 'UP' WHERE "status" = 'DEGRADED'`);
    await queryRunner.query(
      `CREATE TYPE "public"."monitor_status_old" AS ENUM('PENDING', 'UP', 'DOWN', 'PAUSED')`,
    );
    await queryRunner.query(`ALTER TABLE "monitors" ALTER COLUMN "status" DROP DEFAULT`);
    await queryRunner.query(
      `ALTER TABLE "monitors" ALTER COLUMN "status" TYPE "public"."monitor_status_old" USING "status"::"text"::"public"."monitor_status_old"`,
    );
    await queryRunner.query(`ALTER TABLE "monitors" ALTER COLUMN "status" SET DEFAULT 'PENDING'`);
    await queryRunner.query(`DROP TYPE "public"."monitor_status"`);
    await queryRunner.query(`ALTER TYPE "public"."monitor_status_old" RENAME TO "monitor_status"`);
    await queryRunner.query(`ALTER TABLE "monitors" DROP COLUMN "consecutive_slow"`);
    await queryRunner.query(`ALTER TABLE "monitors" DROP COLUMN "degraded_threshold_ms"`);
  }
}
