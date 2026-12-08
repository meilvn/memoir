import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm'

/**
 * media 增加本地 AI 打标字段。幂等：已存在的列跳过。
 * 字段含义见 docs/agent-design.md 第 7.1 节。
 */
export class AddMediaAiTags1797200000000 implements MigrationInterface {
  name = 'AddMediaAiTags1797200000000'

  private readonly columns: Array<{ name: string; definition: TableColumn }> = [
    { name: 'tag_status', definition: new TableColumn({ name: 'tag_status', type: 'varchar', length: '16', default: "'PENDING'" }) },
    { name: 'ai_tags', definition: new TableColumn({ name: 'ai_tags', type: 'jsonb', isNullable: true }) },
    { name: 'scene_summary', definition: new TableColumn({ name: 'scene_summary', type: 'text', isNullable: true }) },
    { name: 'scene_category', definition: new TableColumn({ name: 'scene_category', type: 'varchar', length: '32', isNullable: true }) },
    { name: 'emotional_tone', definition: new TableColumn({ name: 'emotional_tone', type: 'varchar', length: '16', isNullable: true }) },
    { name: 'location', definition: new TableColumn({ name: 'location', type: 'jsonb', isNullable: true }) },
    { name: 'significance', definition: new TableColumn({ name: 'significance', type: 'varchar', length: '16', isNullable: true }) },
    { name: 'tagged_at', definition: new TableColumn({ name: 'tagged_at', type: 'datetime', isNullable: true }) },
  ]

  public async up(q: QueryRunner): Promise<void> {
    const existing: Array<{ name: string }> = await q.query(`PRAGMA table_info("media")`)
    const names = new Set(existing.map((c) => c.name))

    for (const col of this.columns) {
      if (!names.has(col.name)) {
        await q.addColumn('media', col.definition)
      }
    }

    await q.query(`CREATE INDEX IF NOT EXISTS "IDX_media_tag_status" ON "media" ("tag_status")`)
    await q.query(`CREATE INDEX IF NOT EXISTS "IDX_media_scene_category" ON "media" ("scene_category")`)
    await q.query(`CREATE INDEX IF NOT EXISTS "IDX_media_emotional_tone" ON "media" ("emotional_tone")`)

    // 历史媒体没有打标记录，统一置为 FAILED（待重试），不要留空状态误导前端
    await q.query(`UPDATE media SET tag_status = 'FAILED' WHERE tag_status IS NULL OR tag_status = ''`)
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP INDEX IF EXISTS "IDX_media_emotional_tone"`)
    await q.query(`DROP INDEX IF EXISTS "IDX_media_scene_category"`)
    await q.query(`DROP INDEX IF EXISTS "IDX_media_tag_status"`)

    const existing: Array<{ name: string }> = await q.query(`PRAGMA table_info("media")`)
    const names = new Set(existing.map((c) => c.name))
    for (const col of this.columns) {
      if (names.has(col.name)) {
        await q.query(`ALTER TABLE "media" DROP COLUMN "${col.name}"`)
      }
    }
  }
}
