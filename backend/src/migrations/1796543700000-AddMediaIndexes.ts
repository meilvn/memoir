import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * 为 media 表补充业务查询索引：
 * - taken_at：画廊默认排序、日期区间筛选
 * - year/month/day：时间线、年/月/日聚合
 * - album_id：相册详情页筛选
 * - is_favorite：只看收藏
 *
 * 使用 IF NOT EXISTS 保证幂等：老库可能已由 synchronize 建过同名索引。
 */
export class AddMediaIndexes1796543700000 implements MigrationInterface {
  name = 'AddMediaIndexes1796543700000'

  private readonly indexes: Array<[string, string]> = [
    ['IDX_media_taken_at', '"taken_at"'],
    ['IDX_media_year_month_day', '"year", "month", "day"'],
    ['IDX_media_album_id', '"album_id"'],
    ['IDX_media_is_favorite', '"is_favorite"'],
  ]

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [name, columns] of this.indexes) {
      await queryRunner.query(`CREATE INDEX IF NOT EXISTS "${name}" ON "media" (${columns})`)
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const [name] of this.indexes) {
      await queryRunner.query(`DROP INDEX IF EXISTS "${name}"`)
    }
  }
}
