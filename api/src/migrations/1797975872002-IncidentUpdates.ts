import { MigrationInterface, QueryRunner } from 'typeorm';

export class IncidentUpdates1797975872002 implements MigrationInterface {
  name = 'IncidentUpdates1797975872002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "incident_updates" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "incident_id" uuid NOT NULL, "status" character varying(13) NOT NULL, "message" text NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "chk_incident_updates_message" CHECK (char_length("message") BETWEEN 1 AND 2000), CONSTRAINT "chk_incident_updates_status" CHECK ("status" IN ('INVESTIGATING', 'IDENTIFIED', 'MONITORING', 'RESOLVED')), CONSTRAINT "PK_161dab39f96098bce901c2515c0" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_incident_updates_incident" ON "incident_updates" ("incident_id", "created_at") `,
    );
    await queryRunner.query(
      `ALTER TABLE "incident_updates" ADD CONSTRAINT "FK_795f420f5198c93365eef6565f2" FOREIGN KEY ("incident_id") REFERENCES "incidents"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "incident_updates" DROP CONSTRAINT "FK_795f420f5198c93365eef6565f2"`,
    );
    await queryRunner.query(`DROP INDEX "public"."idx_incident_updates_incident"`);
    await queryRunner.query(`DROP TABLE "incident_updates"`);
  }
}
