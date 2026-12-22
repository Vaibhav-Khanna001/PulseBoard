import { MigrationInterface, QueryRunner } from 'typeorm';

export class IncidentHistoryIndex1797975976474 implements MigrationInterface {
  name = 'IncidentHistoryIndex1797975976474';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE INDEX "idx_incidents_started" ON "incidents" ("started_at") `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."idx_incidents_started"`);
  }
}
