import { describe, it, expect } from 'vitest'
import { HttpException, HttpStatus } from '@nestjs/common'
import { LoginThrottleService } from '../src/common/security/login-throttle.service'
import { ConcurrencyLimit } from '../src/common/security/concurrency-limit'

describe('LoginThrottleService', () => {
  it('初始不锁定', () => {
    const t = new LoginThrottleService()
    expect(() => t.assertNotLocked('u', '1.1.1.1')).not.toThrow()
    expect(t.remaining('u', '1.1.1.1')).toBe(5)
  })

  it('连续失败 5 次后锁定并抛 429', () => {
    const t = new LoginThrottleService()
    for (let i = 0; i < 5; i++) t.recordFailure('u', '1.1.1.1')
    expect(() => t.assertNotLocked('u', '1.1.1.1')).toThrow(HttpException)
    try {
      t.assertNotLocked('u', '1.1.1.1')
    } catch (e: any) {
      expect(e.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS)
    }
  })

  it('剩余次数随失败递减', () => {
    const t = new LoginThrottleService()
    t.recordFailure('u', 'ip')
    expect(t.remaining('u', 'ip')).toBe(4)
    t.recordFailure('u', 'ip')
    expect(t.remaining('u', 'ip')).toBe(3)
  })

  it('登录成功后清除计数', () => {
    const t = new LoginThrottleService()
    for (let i = 0; i < 4; i++) t.recordFailure('u', 'ip')
    t.recordSuccess('u', 'ip')
    expect(t.remaining('u', 'ip')).toBe(5)
    expect(() => t.assertNotLocked('u', 'ip')).not.toThrow()
  })

  it('不同 IP 互不影响', () => {
    const t = new LoginThrottleService()
    for (let i = 0; i < 5; i++) t.recordFailure('u', '1.1.1.1')
    expect(() => t.assertNotLocked('u', '1.1.1.1')).toThrow()
    expect(() => t.assertNotLocked('u', '2.2.2.2')).not.toThrow()
  })

  it('不同账号互不影响', () => {
    const t = new LoginThrottleService()
    for (let i = 0; i < 5; i++) t.recordFailure('a', 'ip')
    expect(() => t.assertNotLocked('a', 'ip')).toThrow()
    expect(() => t.assertNotLocked('b', 'ip')).not.toThrow()
  })

  it('账号大小写不敏感', () => {
    const t = new LoginThrottleService()
    for (let i = 0; i < 5; i++) t.recordFailure('Admin', 'ip')
    expect(() => t.assertNotLocked('admin', 'ip')).toThrow()
  })
})

describe('ConcurrencyLimit', () => {
  it('限制同时执行数量', async () => {
    const limit = new ConcurrencyLimit(2, 10)
    let peak = 0
    let current = 0

    const task = () =>
      limit.run(async () => {
        current++
        peak = Math.max(peak, current)
        await new Promise((r) => setTimeout(r, 30))
        current--
        return true
      })

    await Promise.all([task(), task(), task(), task(), task(), task()])
    expect(peak).toBe(2)
  })

  it('队列满时抛 429', async () => {
    const limit = new ConcurrencyLimit(1, 1)
    const slow = () => new Promise((r) => setTimeout(r, 100))

    const first = limit.run(slow)
    const second = limit.run(slow)
    // 第三个：1 个执行中 + 1 个排队 = 已满
    await expect(limit.run(slow)).rejects.toThrow(HttpException)

    await Promise.all([first, second])
  })

  it('任务抛错也会释放并发位', async () => {
    const limit = new ConcurrencyLimit(1, 5)
    await expect(limit.run(async () => { throw new Error('boom') })).rejects.toThrow('boom')
    // 仍有并发位可用
    await expect(limit.run(async () => 'ok')).resolves.toBe('ok')
    expect(limit.stats.running).toBe(0)
  })

  it('stats 反映当前状态', async () => {
    const limit = new ConcurrencyLimit(1, 5)
    const p = limit.run(() => new Promise((r) => setTimeout(r, 50)))
    expect(limit.stats.running).toBe(1)
    await p
    expect(limit.stats.running).toBe(0)
  })
})
