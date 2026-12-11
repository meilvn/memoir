import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * V3-C2 幂等迁移：
 * 1. 创建 family_milestones（家庭重要纪念日）
 * 2. 创建 people（人物聚类与命名表）与 media_faces（照片人脸/出镜关联表）
 * 3. media 表新增 face_scanned_at（增量人脸扫描水位标记）
 */
export class AddMilestonesAndFaces1797700000000 implements MigrationInterface {
  name = 'AddMilestonesAndFaces1797700000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "family_milestones" (
        "id" varchar PRIMARY KEY NOT NULL,
        "family_id" varchar(64),
        "created_by" varchar(64),
        "title" varchar(80) NOT NULL,
        "milestone_date" varchar(10) NOT NULL,
        "kind" varchar(24) NOT NULL DEFAULT ('anniversary'),
        "repeat_yearly" boolean NOT NULL DEFAULT (1),
        "note" text,
        "cover_media_id" varchar(64),
        "created_at" datetime NOT NULL DEFAULT (datetime('now')),
        "updated_at" datetime NOT NULL DEFAULT (datetime('now'))
      )
    `)
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_family_milestones_family_id" ON "family_milestones" ("family_id")`,
    )
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_family_milestones_created_by" ON "family_milestones" ("created_by")`,
    )

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "people" (
        "id" varchar PRIMARY KEY NOT NULL,
        "family_id" varchar(64),
        "owner_id" varchar(64),
        "name" varchar(64) NOT NULL DEFAULT (''),
        "cover_media_id" varchar(64),
        "cover_box" jsonb,
        "avg_descriptor" jsonb,
        "is_hidden" boolean NOT NULL DEFAULT (0),
        "created_at" datetime NOT NULL DEFAULT (datetime('now')),
        "updated_at" datetime NOT NULL DEFAULT (datetime('now'))
      )
    `)
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_people_family_id" ON "people" ("family_id")`)
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_people_owner_id" ON "people" ("owner_id")`)

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "media_faces" (
        "id" varchar PRIMARY KEY NOT NULL,
        "media_id" varchar(64) NOT NULL,
        "person_id" varchar(64),
        "box" jsonb,
        "descriptor" jsonb,
        "confidence" float,
        "source" varchar(16) NOT NULL DEFAULT ('auto'),
        "created_at" datetime NOT NULL DEFAULT (datetime('now')),
        CONSTRAINT "FK_media_faces_media" FOREIGN KEY ("media_id") REFERENCES "media" ("id") ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_media_faces_person" FOREIGN KEY ("person_id") REFERENCES "people" ("id") ON DELETE SET NULL ON UPDATE NO ACTION
      )
    `)
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_media_faces_media_id" ON "media_faces" ("media_id")`)
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_media_faces_person_id" ON "media_faces" ("person_id")`)

    const mediaCols = (await queryRunner.query(`PRAGMA table_info("media")`)) as Array<{ name: string }>
    if (!mediaCols.some((c) => c.name === 'face_scanned_at')) {
      await queryRunner.query(`ALTER TABLE "media" ADD COLUMN "face_scanned_at" datetime`)
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "media_faces"`)
    await queryRunner.query(`DROP TABLE IF EXISTS "people"`)
    await queryRunner.query(`DROP TABLE IF EXISTS "family_milestones"`)
  }
}
