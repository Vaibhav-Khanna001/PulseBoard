import type { MigrationInterface, QueryRunner } from 'typeorm';

export class Baseline1797970415985 implements MigrationInterface {
  name = 'Baseline1797970415985';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Databases created by v1's schema sync already have exactly this schema
    // (same entities); adopt it instead of failing on "relation already exists".
    if (await queryRunner.hasTable('monitors')) return;
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);
    await queryRunner.query(
      `CREATE TYPE "public"."monitor_status" AS ENUM('PENDING', 'UP', 'DOWN', 'PAUSED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "monitors" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(100) NOT NULL, "url" text NOT NULL, "method" character varying(4) NOT NULL DEFAULT 'GET', "interval_seconds" integer NOT NULL DEFAULT '60', "timeout_ms" integer NOT NULL DEFAULT '5000', "expected_status" integer, "failure_threshold" integer NOT NULL DEFAULT '2', "is_active" boolean NOT NULL DEFAULT true, "is_public" boolean NOT NULL DEFAULT true, "status" "public"."monitor_status" NOT NULL DEFAULT 'PENDING', "consecutive_failures" integer NOT NULL DEFAULT '0', "next_check_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "last_checked_at" TIMESTAMP WITH TIME ZONE, "last_response_time_ms" integer, "webhook_url" text, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "chk_monitors_threshold" CHECK ("failure_threshold" BETWEEN 1 AND 10), CONSTRAINT "chk_monitors_timeout" CHECK ("timeout_ms" BETWEEN 1000 AND 30000), CONSTRAINT "chk_monitors_interval" CHECK ("interval_seconds" BETWEEN 10 AND 3600), CONSTRAINT "chk_monitors_method" CHECK ("method" IN ('GET', 'HEAD')), CONSTRAINT "PK_193902e2013887310490284cdbe" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_monitors_due" ON "monitors" ("next_check_at") WHERE "is_active" = true`,
    );
    await queryRunner.query(
      `CREATE TABLE "check_results" ("id" BIGSERIAL NOT NULL, "monitor_id" uuid NOT NULL, "checked_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "is_up" boolean NOT NULL, "status_code" integer, "response_time_ms" integer, "error" text, CONSTRAINT "PK_2af4caf20da46ce834ba71ad38f" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_check_results_monitor_time" ON "check_results" ("monitor_id", "checked_at") `,
    );
    await queryRunner.query(
      `CREATE TABLE "incidents" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "monitor_id" uuid NOT NULL, "started_at" TIMESTAMP WITH TIME ZONE NOT NULL, "resolved_at" TIMESTAMP WITH TIME ZONE, "cause" text NOT NULL, CONSTRAINT "PK_ccb34c01719889017e2246469f9" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_incidents_monitor_started" ON "incidents" ("monitor_id", "started_at") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_open_incident" ON "incidents" ("monitor_id") WHERE "resolved_at" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "check_results" ADD CONSTRAINT "FK_d6857cf6525d8c4e293eb231c3b" FOREIGN KEY ("monitor_id") REFERENCES "monitors"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "incidents" ADD CONSTRAINT "FK_fc28fc30d8458756861ec6466e4" FOREIGN KEY ("monitor_id") REFERENCES "monitors"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "incidents" DROP CONSTRAINT "FK_fc28fc30d8458756861ec6466e4"`,
    );
    await queryRunner.query(
      `ALTER TABLE "check_results" DROP CONSTRAINT "FK_d6857cf6525d8c4e293eb231c3b"`,
    );
    await queryRunner.query(`DROP INDEX "public"."uq_open_incident"`);
    await queryRunner.query(`DROP INDEX "public"."idx_incidents_monitor_started"`);
    await queryRunner.query(`DROP TABLE "incidents"`);
    await queryRunner.query(`DROP INDEX "public"."idx_check_results_monitor_time"`);
    await queryRunner.query(`DROP TABLE "check_results"`);
    await queryRunner.query(`DROP INDEX "public"."idx_monitors_due"`);
    await queryRunner.query(`DROP TABLE "monitors"`);
    await queryRunner.query(`DROP TYPE "public"."monitor_status"`);
  }
}
