import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * 一个媒体只允许一条备注（故事）。
 *
 * 原实现靠 `findOne -> 有则更新 / 无则插入` 判断，并发保存同一 mediaId 时
 * 两个请求都会判定“不存在”从而各插一条，产生重复备注。
 * 这里补上数据库唯一索引，配合 `upsert(..., { conflictPaths: ['mediaId'] })`
 * 由 SQLite 的 INSERT ... ON CONFLICT 保证原子性。
 *
 * 说明：若历史数据里已存在重复 media_id，建索引会失败。
 * 因此先做一次去重（每个 media_id 只保留 updated_at 最新的一条）。
 */
export class AddNoteUniqueIndex1796543800000 implements MigrationInterface {
  name = 'AddNoteUniqueIndex1796543800000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. 清理历史重复数据，只保留更新时间最新（相同时取 rowid 最大）的一条
    await queryRunner.query(`
      DELETE FROM "notes"
      WHERE "id" NOT IN (
        SELECT "id" FROM (
          SELECT "id",
                 ROW_NUMBER() OVER (
                   PARTITION BY "media_id"
                   ORDER BY "updated_at" DESC, "rowid" DESC
                 ) AS rn
          FROM "notes"
        )
        WHERE rn = 1
      )
    `)

    // 2. 建唯一索引（IF NOT EXISTS 保证幂等，老库可能已由 synchronize 建过）
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_notes_media_id" ON "notes" ("media_id")`,
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_notes_media_id"`)
  }
}
