import type { MigrationInterface, QueryRunner } from 'typeorm';

export class MonitorTypes1797971466115 implements MigrationInterface {
  name = 'MonitorTypes1797971466115';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "monitors" ADD "type" character varying(10) NOT NULL DEFAULT 'HTTP'`,
    );
    await queryRunner.query(`ALTER TABLE "monitors" ADD "group_name" character varying(50)`);
    await queryRunner.query(`ALTER TABLE "monitors" ADD "keyword" character varying(200)`);
    await queryRunner.query(`ALTER TABLE "monitors" ADD "json_path" character varying(200)`);
    await queryRunner.query(`ALTER TABLE "monitors" ADD "json_expected" character varying(200)`);
    await queryRunner.query(`ALTER TABLE "monitors" ADD "dns_record_type" character varying(5)`);
    await queryRunner.query(`ALTER TABLE "monitors" ADD "dns_expected" character varying(255)`);
    await queryRunner.query(`ALTER TABLE "monitors" ADD "tls_min_days" integer`);
    await queryRunner.query(
      `ALTER TABLE "monitors" ADD "cert_expires_at" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(`ALTER TABLE "monitors" ADD "heartbeat_token" character varying(64)`);
    await queryRunner.query(
      `ALTER TABLE "monitors" ADD CONSTRAINT "UQ_15d81ab70f2bbf41035d45e4636" UNIQUE ("heartbeat_token")`,
    );
    await queryRunner.query(
      `ALTER TABLE "monitors" ADD "last_heartbeat_at" TIMESTAMP WITH TIME ZONE`,
    );
    // TypeORM does not diff the body of a CHECK it already knows by name: widened by hand.
    await queryRunner.query(`ALTER TABLE "monitors" DROP CONSTRAINT "chk_monitors_interval"`);
    await queryRunner.query(
      `ALTER TABLE "monitors" ADD CONSTRAINT "chk_monitors_interval" CHECK ("interval_seconds" BETWEEN 10 AND 86400)`,
    );
    await queryRunner.query(
      `ALTER TABLE "monitors" ADD CONSTRAINT "chk_monitors_type" CHECK ("type" IN ('HTTP', 'KEYWORD', 'JSON', 'TCP', 'DNS', 'TLS', 'HEARTBEAT'))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "monitors" DROP CONSTRAINT "chk_monitors_type"`);
    await queryRunner.query(`ALTER TABLE "monitors" DROP CONSTRAINT "chk_monitors_interval"`);
    await queryRunner.query(
      `ALTER TABLE "monitors" ADD CONSTRAINT "chk_monitors_interval" CHECK ("interval_seconds" BETWEEN 10 AND 3600)`,
    );
    await queryRunner.query(`ALTER TABLE "monitors" DROP COLUMN "last_heartbeat_at"`);
    await queryRunner.query(
      `ALTER TABLE "monitors" DROP CONSTRAINT "UQ_15d81ab70f2bbf41035d45e4636"`,
    );
    await queryRunner.query(`ALTER TABLE "monitors" DROP COLUMN "heartbeat_token"`);
    await queryRunner.query(`ALTER TABLE "monitors" DROP COLUMN "cert_expires_at"`);
    await queryRunner.query(`ALTER TABLE "monitors" DROP COLUMN "tls_min_days"`);
    await queryRunner.query(`ALTER TABLE "monitors" DROP COLUMN "dns_expected"`);
    await queryRunner.query(`ALTER TABLE "monitors" DROP COLUMN "dns_record_type"`);
    await queryRunner.query(`ALTER TABLE "monitors" DROP COLUMN "json_expected"`);
    await queryRunner.query(`ALTER TABLE "monitors" DROP COLUMN "json_path"`);
    await queryRunner.query(`ALTER TABLE "monitors" DROP COLUMN "keyword"`);
    await queryRunner.query(`ALTER TABLE "monitors" DROP COLUMN "group_name"`);
    await queryRunner.query(`ALTER TABLE "monitors" DROP COLUMN "type"`);
  }
}
