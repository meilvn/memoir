import { Injectable, HttpException, HttpStatus, Logger } from '@nestjs/common'

interface Bucket {
  /** 失败时间戳，按滑动窗口清理 */
  failures: number[]
  /** 锁定截止时间 */
  lockedUntil: number
}

/**
 * 登录失败限流：按「账号 + IP」双维度计数，超阈值临时锁定。
 * 纯内存实现，进程重启即清空，足以覆盖家庭内网场景。
 */
@Injectable()
export class LoginThrottleService {
  private readonly logger = new Logger(LoginThrottleService.name)
  private readonly buckets = new Map<string, Bucket>()

  /** 窗口内允许的失败次数 */
  private readonly maxFailures = 5
  /** 滑动窗口长度 */
  private readonly windowMs = 15 * 60 * 1000
  /** 超限后的锁定时长 */
  private readonly lockMs = 15 * 60 * 1000

  private key(identifier: string, ip: string) {
    return `${identifier.toLowerCase()}@${ip}`
  }

  /** 登录前调用，已锁定则抛 429 */
  assertNotLocked(identifier: string, ip: string) {
    this.sweep()
    const b = this.buckets.get(this.key(identifier, ip))
    if (!b) return
    const left = b.lockedUntil - Date.now()
    if (left > 0) {
      const minutes = Math.ceil(left / 60000)
      throw new HttpException(
        `登录失败次数过多，请 ${minutes} 分钟后再试`,
        HttpStatus.TOO_MANY_REQUESTS,
      )
    }
  }

  /** 登录失败时记录 */
  recordFailure(identifier: string, ip: string) {
    const k = this.key(identifier, ip)
    const now = Date.now()
    const b = this.buckets.get(k) || { failures: [], lockedUntil: 0 }
    b.failures = b.failures.filter((t) => now - t < this.windowMs)
    b.failures.push(now)

    if (b.failures.length >= this.maxFailures) {
      b.lockedUntil = now + this.lockMs
      b.failures = []
      this.logger.warn(`登录失败次数过多，已锁定 ${identifier} (${ip})`)
    }
    this.buckets.set(k, b)
  }

  /** 登录成功后清除计数 */
  recordSuccess(identifier: string, ip: string) {
    this.buckets.delete(this.key(identifier, ip))
  }

  /** 剩余可尝试次数，用于前端提示 */
  remaining(identifier: string, ip: string): number {
    const b = this.buckets.get(this.key(identifier, ip))
    if (!b) return this.maxFailures
    const now = Date.now()
    const recent = b.failures.filter((t) => now - t < this.windowMs).length
    return Math.max(0, this.maxFailures - recent)
  }

  /** 定期清理过期条目，避免 Map 无限增长 */
  private sweep() {
    if (this.buckets.size < 500) return
    const now = Date.now()
    for (const [k, b] of this.buckets) {
      const expired = b.lockedUntil < now && b.failures.every((t) => now - t >= this.windowMs)
      if (expired) this.buckets.delete(k)
    }
  }
}
