import { MigrationInterface, QueryRunner } from 'typeorm';

export class SloTargets1797974671856 implements MigrationInterface {
  name = 'SloTargets1797974671856';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "monitors" ADD "slo_target" double precision`);
    await queryRunner.query(
      `ALTER TABLE "monitors" ADD "slo_alert_level" character varying(6) NOT NULL DEFAULT 'NONE'`,
    );
    await queryRunner.query(
      `ALTER TABLE "monitors" ADD CONSTRAINT "chk_monitors_slo_alert" CHECK ("slo_alert_level" IN ('NONE', 'TICKET', 'PAGE'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "monitors" ADD CONSTRAINT "chk_monitors_slo" CHECK ("slo_target" BETWEEN 90 AND 99.999)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "monitors" DROP CONSTRAINT "chk_monitors_slo"`);
    await queryRunner.query(`ALTER TABLE "monitors" DROP CONSTRAINT "chk_monitors_slo_alert"`);
    await queryRunner.query(`ALTER TABLE "monitors" DROP COLUMN "slo_alert_level"`);
    await queryRunner.query(`ALTER TABLE "monitors" DROP COLUMN "slo_target"`);
  }
}
