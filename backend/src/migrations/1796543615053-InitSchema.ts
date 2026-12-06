import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * 基线迁移：当前数据库已由 synchronize 建好表，这里不做结构变更。
 *
 * 作用是把现有库纳入 migrations 版本管理：新环境请先执行
 *   npm run migration:run
 * 这一步会在库里记录已执行的迁移（相当于对已有库「标记为已同步」），
 * 之后的表结构变更都通过新增 migration 完成，不再依赖 synchronize。
 */
export class InitSchema1796543615053 implements MigrationInterface {
  name = 'InitSchema1796543615053'

  public async up(_queryRunner: QueryRunner): Promise<void> {
    // 基线迁移，无结构变更
  }

  public async down(_queryRunner: QueryRunner): Promise<void> {
    // 基线迁移，无结构变更
  }
}
