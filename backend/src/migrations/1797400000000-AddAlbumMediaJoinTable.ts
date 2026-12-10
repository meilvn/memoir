import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * 新增 album_media 多对多关联表，并把历史 media.album_id 数据无缝迁移进去。
 * 幂等：表、索引与回填记录重复执行均安全；media.album_id 列保留为空兼容旧结构。
 */
export class AddAlbumMediaJoinTable1797400000000 implements MigrationInterface {
  name = 'AddAlbumMediaJoinTable1797400000000'

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`
      CREATE TABLE IF NOT EXISTS "album_media" (
        "album_id" varchar NOT NULL,
        "media_id" varchar NOT NULL,
        "added_at" datetime NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY ("album_id", "media_id"),
        CONSTRAINT "FK_album_media_album" FOREIGN KEY ("album_id") REFERENCES "albums" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_album_media_media" FOREIGN KEY ("media_id") REFERENCES "media" ("id") ON DELETE CASCADE
      )
    `)
    await q.query(
      `CREATE INDEX IF NOT EXISTS "IDX_album_media_album_id" ON "album_media" ("album_id")`,
    )
    await q.query(
      `CREATE INDEX IF NOT EXISTS "IDX_album_media_media_id" ON "album_media" ("media_id")`,
    )

    // 回填历史单外键归属（仅回填相册真实存在的记录，避免脏外键报错）
    await q.query(`
      INSERT OR IGNORE INTO "album_media" ("album_id", "media_id")
      SELECT m."album_id", m."id"
      FROM "media" m
      INNER JOIN "albums" a ON a."id" = m."album_id"
      WHERE m."album_id" IS NOT NULL
    `)
  }

  public async down(q: QueryRunner): Promise<void> {
    // 回滚时尽量将每张照片的首个相册归属写回 media.album_id
    await q.query(`
      UPDATE "media"
      SET "album_id" = (
        SELECT am."album_id"
        FROM "album_media" am
        WHERE am."media_id" = "media"."id"
        ORDER BY am."added_at" ASC
        LIMIT 1
      )
      WHERE "album_id" IS NULL
    `)
    await q.query(`DROP INDEX IF EXISTS "IDX_album_media_media_id"`)
    await q.query(`DROP INDEX IF EXISTS "IDX_album_media_album_id"`)
    await q.query(`DROP TABLE IF EXISTS "album_media"`)
  }
}
