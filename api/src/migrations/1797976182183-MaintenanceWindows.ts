import { MigrationInterface, QueryRunner } from 'typeorm';

export class MaintenanceWindows1797976182183 implements MigrationInterface {
  name = 'MaintenanceWindows1797976182183';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "maintenance_windows" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "title" character varying(120) NOT NULL, "starts_at" TIMESTAMP WITH TIME ZONE NOT NULL, "ends_at" TIMESTAMP WITH TIME ZONE NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "chk_maintenance_period" CHECK ("ends_at" > "starts_at"), CONSTRAINT "PK_c939ec0e19687a7d64b5e357d28" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "maintenance_window_monitors" ("maintenance_window_id" uuid NOT NULL, "monitor_id" uuid NOT NULL, CONSTRAINT "PK_3a255534a735a7b6463d4bdbdc2" PRIMARY KEY ("maintenance_window_id", "monitor_id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_5cae246ec4b18bdb8da202ded7" ON "maintenance_window_monitors" ("maintenance_window_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_c64a44d937aa5bb452a0847083" ON "maintenance_window_monitors" ("monitor_id") `,
    );
    await queryRunner.query(`ALTER TYPE "public"."monitor_status" RENAME TO "monitor_status_old"`);
    await queryRunner.query(
      `CREATE TYPE "public"."monitor_status" AS ENUM('PENDING', 'UP', 'DEGRADED', 'DOWN', 'PAUSED', 'MAINTENANCE')`,
    );
    await queryRunner.query(`ALTER TABLE "monitors" ALTER COLUMN "status" DROP DEFAULT`);
    await queryRunner.query(
      `ALTER TABLE "monitors" ALTER COLUMN "status" TYPE "public"."monitor_status" USING "status"::"text"::"public"."monitor_status"`,
    );
    await queryRunner.query(`ALTER TABLE "monitors" ALTER COLUMN "status" SET DEFAULT 'PENDING'`);
    await queryRunner.query(`DROP TYPE "public"."monitor_status_old"`);
    await queryRunner.query(
      `ALTER TABLE "maintenance_window_monitors" ADD CONSTRAINT "FK_5cae246ec4b18bdb8da202ded7a" FOREIGN KEY ("maintenance_window_id") REFERENCES "maintenance_windows"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );
    await queryRunner.query(
      `ALTER TABLE "maintenance_window_monitors" ADD CONSTRAINT "FK_c64a44d937aa5bb452a0847083c" FOREIGN KEY ("monitor_id") REFERENCES "monitors"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // The old enum has no MAINTENANCE: those monitors start over as PENDING.
    await queryRunner.query(`UPDATE "monitors" SET "status" = 'PENDING' WHERE "status" = 'MAINTENANCE'`);
    await queryRunner.query(
      `ALTER TABLE "maintenance_window_monitors" DROP CONSTRAINT "FK_c64a44d937aa5bb452a0847083c"`,
    );
    await queryRunner.query(
      `ALTER TABLE "maintenance_window_monitors" DROP CONSTRAINT "FK_5cae246ec4b18bdb8da202ded7a"`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."monitor_status_old" AS ENUM('PENDING', 'UP', 'DEGRADED', 'DOWN', 'PAUSED')`,
    );
    await queryRunner.query(`ALTER TABLE "monitors" ALTER COLUMN "status" DROP DEFAULT`);
    await queryRunner.query(
      `ALTER TABLE "monitors" ALTER COLUMN "status" TYPE "public"."monitor_status_old" USING "status"::"text"::"public"."monitor_status_old"`,
    );
    await queryRunner.query(`ALTER TABLE "monitors" ALTER COLUMN "status" SET DEFAULT 'PENDING'`);
    await queryRunner.query(`DROP TYPE "public"."monitor_status"`);
    await queryRunner.query(`ALTER TYPE "public"."monitor_status_old" RENAME TO "monitor_status"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_c64a44d937aa5bb452a0847083"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_5cae246ec4b18bdb8da202ded7"`);
    await queryRunner.query(`DROP TABLE "maintenance_window_monitors"`);
    await queryRunner.query(`DROP TABLE "maintenance_windows"`);
  }
}
