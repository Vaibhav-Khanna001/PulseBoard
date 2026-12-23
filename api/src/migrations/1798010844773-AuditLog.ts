import { MigrationInterface, QueryRunner } from 'typeorm';

export class AuditLog1798010844773 implements MigrationInterface {
  name = 'AuditLog1798010844773';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "audit_events" ("id" BIGSERIAL NOT NULL, "at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "actor_id" uuid, "actor_name" character varying(100), "actor_email" character varying(254), "action" character varying(40) NOT NULL, "target_id" character varying(64), "target_name" character varying(200), "detail" character varying(200), CONSTRAINT "PK_910f64d901a5c3e9878f0d4a407" PRIMARY KEY ("id"))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "audit_events"`);
  }
}
