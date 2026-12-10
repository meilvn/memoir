import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm'

/**
 * media 增加多档缩略图路径 jsonb 列 thumbnails（{ s200, s400, s800, s1600 }）。
 * 幂等：已存在的列跳过。老数据为 null，前端回退 thumbnailPath / originalPath。
 */
export class AddMediaThumbnails1797300000000 implements MigrationInterface {
  name = 'AddMediaThumbnails1797300000000'

  private readonly columns: Array<{ name: string; definition: TableColumn }> = [
    { name: 'thumbnails', definition: new TableColumn({ name: 'thumbnails', type: 'jsonb', isNullable: true }) },
  ]

  public async up(q: QueryRunner): Promise<void> {
    const existing: Array<{ name: string }> = await q.query(`PRAGMA table_info("media")`)
    const names = new Set(existing.map((c) => c.name))

    for (const col of this.columns) {
      if (!names.has(col.name)) {
        await q.addColumn('media', col.definition)
      }
    }
  }

  public async down(q: QueryRunner): Promise<void> {
    const existing: Array<{ name: string }> = await q.query(`PRAGMA table_info("media")`)
    const names = new Set(existing.map((c) => c.name))
    for (const col of this.columns) {
      if (names.has(col.name)) {
        await q.query(`ALTER TABLE "media" DROP COLUMN "${col.name}"`)
      }
    }
  }
}
