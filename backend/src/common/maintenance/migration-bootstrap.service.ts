import { Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { DataSource } from 'typeorm'
import { BackupHealthService } from './backup-health.service'

/**
 * 启动迁移自检：
 * - 生产环境或显式 DB_AUTO_MIGRATE=true 时，连接建立后自动执行全部幂等迁移；
 * - 升级前若库里已有数据，先拍一份 pre-migrate 保底快照，再升表，
 *   保证桌面端升级安装包不会因表结构不匹配而丢老照片/老故事。
 */
@Injectable()
export class MigrationBootstrapService implements OnModuleInit {
  private readonly logger = new Logger(MigrationBootstrapService.name)

  constructor(
    private readonly dataSource: DataSource,
    private readonly backup: BackupHealthService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (process.env.NODE_ENV === 'test') return
    const enabled =
      process.env.NODE_ENV === 'production' || process.env.DB_AUTO_MIGRATE === 'true'
    if (!enabled) return

    try {
      const pending = await this.dataSource.showMigrations()
      if (!pending) {
        this.logger.log('数据库表结构已是最新，无需迁移')
        return
      }

      if (await this.hasData()) {
        const record = await this.backup.createBackup('pre-migrate')
        this.logger.log(`升级前已生成保底快照: ${record.filename}`)
      }

      const before = await this.appliedCount()
      await this.dataSource.runMigrations()
      const after = await this.appliedCount()
      this.logger.log(`自动迁移完成：新增 ${Math.max(0, after - before)} 份迁移，当前版本 ${after}`)
    } catch (err: any) {
      // 迁移失败必须让进程退出，避免带着旧表结构继续服务导致数据错乱
      this.logger.error(`自动迁移失败: ${err?.message}`, err?.stack)
      throw err
    }
  }

  private async appliedCount(): Promise<number> {
    try {
      const rows = await this.dataSource.query('SELECT COUNT(*) AS c FROM migrations')
      return Number(rows?.[0]?.c ?? 0) || 0
    } catch {
      return 0
    }
  }

  private async hasData(): Promise<boolean> {
    try {
      const rows = await this.dataSource.query(`
        SELECT (SELECT COUNT(*) FROM users) + (SELECT COUNT(*) FROM media) AS c
      `)
      return Number(rows?.[0]?.c ?? 0) > 0
    } catch {
      // 老库缺表时视为空库，不需要保底快照
      return false
    }
  }
}
