import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm'

/**
 * media 新增软删除列 deleted_at（回收站 30 天保留）与内容哈希列 content_hash（SHA-256 去重）。
 * 幂等：已存在的列或索引自动跳过。
 */
export class AddMediaTrashAndHash1797500000000 implements MigrationInterface {
  name = 'AddMediaTrashAndHash1797500000000'

  public async up(q: QueryRunner): Promise<void> {
    const existing: Array<{ name: string }> = await q.query(`PRAGMA table_info("media")`)
    const names = new Set(existing.map((c) => c.name))

    if (!names.has('deleted_at')) {
      await q.addColumn(
        'media',
        new TableColumn({ name: 'deleted_at', type: 'datetime', isNullable: true }),
      )
    }
    if (!names.has('content_hash')) {
      await q.addColumn(
        'media',
        new TableColumn({ name: 'content_hash', type: 'varchar', length: '64', isNullable: true }),
      )
    }

    await q.query(
      `CREATE INDEX IF NOT EXISTS "IDX_media_deleted_at" ON "media" ("deleted_at")`,
    )
    await q.query(
      `CREATE INDEX IF NOT EXISTS "IDX_media_content_hash" ON "media" ("content_hash")`,
    )
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP INDEX IF EXISTS "IDX_media_content_hash"`)
    await q.query(`DROP INDEX IF EXISTS "IDX_media_deleted_at"`)
    const existing: Array<{ name: string }> = await q.query(`PRAGMA table_info("media")`)
    const names = new Set(existing.map((c) => c.name))
    if (names.has('content_hash')) {
      await q.query(`ALTER TABLE "media" DROP COLUMN "content_hash"`)
    }
    if (names.has('deleted_at')) {
      await q.query(`ALTER TABLE "media" DROP COLUMN "deleted_at"`)
    }
  }
}
