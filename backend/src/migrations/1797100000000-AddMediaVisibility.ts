import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm'

/** media 增加 visibility 字段，并把已归属家庭组的媒体设为 FAMILY。幂等。 */
export class AddMediaVisibility1797100000000 implements MigrationInterface {
  name = 'AddMediaVisibility1797100000000'

  public async up(q: QueryRunner): Promise<void> {
    const cols: Array<{ name: string }> = await q.query(`PRAGMA table_info("media")`)
    if (!cols.some((c) => c.name === 'visibility')) {
      await q.addColumn(
        'media',
        new TableColumn({ name: 'visibility', type: 'varchar', length: '16', default: "'PRIVATE'" }),
      )
    }

    await q.query(`CREATE INDEX IF NOT EXISTS "IDX_media_visibility" ON "media" ("visibility")`)
    // 已归属家庭组的媒体改为组内可见
    await q.query(`UPDATE media SET visibility = 'FAMILY' WHERE family_id IS NOT NULL`)
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP INDEX IF EXISTS "IDX_media_visibility"`)
    const cols: Array<{ name: string }> = await q.query(`PRAGMA table_info("media")`)
    if (cols.some((c) => c.name === 'visibility')) {
      await q.query(`ALTER TABLE "media" DROP COLUMN "visibility"`)
    }
  }
}
