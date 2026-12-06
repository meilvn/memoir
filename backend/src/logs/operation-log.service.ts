import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository, LessThan } from 'typeorm'
import { OperationLog } from './operation-log.entity'
import { QueryOperationLogDto } from './dto/query-operation-log.dto'

export interface CreateOperationLogInput {
  userId?: string | null
  username?: string | null
  module: string
  action: string
  method: string
  path: string
  targetId?: string | null
  requestBody?: string | null
  success: boolean
  statusCode: number
  errorMessage?: string | null
  ip?: string | null
  userAgent?: string | null
  traceId?: string | null
}

// 操作日志仅保留最近 30 天，超出的由启动任务与每日定时任务清理
const LOG_RETENTION_DAYS = 30
const CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000 // 每 24 小时清理一次

@Injectable()
export class OperationLogService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OperationLogService.name)
  private cleanupTimer: NodeJS.Timeout | null = null

  constructor(
    @InjectRepository(OperationLog)
    private operationLogRepository: Repository<OperationLog>,
  ) {}

  onModuleInit() {
    // 启动时先清一次，避免服务重启后堆积的过期数据一直留存
    this.cleanupOldLogs().catch((e) =>
      this.logger.error(`启动清理旧日志失败: ${e?.message}`),
    )
    this.cleanupTimer = setInterval(() => {
      this.cleanupOldLogs().catch((e) =>
        this.logger.error(`定时清理旧日志失败: ${e?.message}`),
      )
    }, CLEANUP_INTERVAL_MS)
  }

  onModuleDestroy() {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer)
      this.cleanupTimer = null
    }
  }

  async create(input: CreateOperationLogInput): Promise<void> {
    const log = this.operationLogRepository.create(input)
    await this.operationLogRepository.save(log)
  }

  async findAll(query: QueryOperationLogDto) {
    // 查询前先清一次，保证页面不会展示已过期的数据
    await this.cleanupOldLogs().catch(() => {})

    const page = query.page || 1
    const pageSize = Math.min(query.pageSize || 20, 100)

    const qb = this.operationLogRepository.createQueryBuilder('log')

    if (query.module) qb.andWhere('log.module = :module', { module: query.module })
    if (query.action) qb.andWhere('log.action LIKE :action', { action: `%${query.action}%` })
    if (query.userId) qb.andWhere('log.user_id = :userId', { userId: query.userId })
    if (query.username) qb.andWhere('log.username LIKE :username', { username: `%${query.username}%` })
    if (query.success !== undefined) {
      qb.andWhere('log.success = :success', { success: query.success === 'true' })
    }
    if (query.startDate) qb.andWhere('log.created_at >= :startDate', { startDate: query.startDate })
    if (query.endDate) qb.andWhere('log.created_at <= :endDate', { endDate: query.endDate })

    qb.orderBy('log.created_at', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)

    const [items, total] = await qb.getManyAndCount()

    return {
      items: items.map((item) => ({ ...item, requestBody: this.parseBody(item.requestBody) })),
      total,
      page,
      pageSize,
    }
  }

  // 删除超过保留期的日志，返回删除条数
  async cleanupOldLogs(): Promise<number> {
    const cutoff = new Date(Date.now() - LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000)
    const res = await this.operationLogRepository.delete({ createdAt: LessThan(cutoff) })
    if (res.affected && res.affected > 0) {
      this.logger.log(`清理超过 ${LOG_RETENTION_DAYS} 天的操作日志 ${res.affected} 条`)
    }
    return res.affected || 0
  }

  private parseBody(raw?: string | null): any {
    if (!raw) return null
    try {
      return JSON.parse(raw)
    } catch {
      return raw
    }
  }
}
