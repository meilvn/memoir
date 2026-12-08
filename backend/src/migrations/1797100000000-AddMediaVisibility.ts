import { MigrationInterface, QueryRunner, TableColumn, TableIndex } from 'typeorm'

/** media 增加 visibility 字段：有家庭组的设为 FAMILY，其余为 PRIVATE。 */
export class AddMediaVisibility1797100000000 implements MigrationInterface {
  name = 'AddMediaVisibility1797100000000'

  public async up(q: QueryRunner): Promise<void> {
    await q.addColumn(
      'media',
      new TableColumn({ name: 'visibility', type: 'varchar', length: '16', default: `'PRIVATE'` }),
    )
    await q.createIndex('media', new TableIndex({ name: 'IDX_media_visibility', columnNames: ['visibility'] }))

    // 已归属家庭组的媒体改为组内可见
    await q.query("UPDATE media SET visibility = 'FAMILY' WHERE family_id IS NOT NULL")
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.dropIndex('media', 'IDX_media_visibility')
    await q.dropColumn('media', 'visibility')
  }
}
