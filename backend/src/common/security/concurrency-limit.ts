import { HttpException, HttpStatus } from '@nestjs/common'

/**
 * 并发任务限制器：限制同时执行的重任务数量。
 * sharp/ffmpeg 是 CPU 密集操作，并发过高会阻塞事件循环，导致所有请求超时。
 */
export class ConcurrencyLimit {
  private running = 0
  private readonly queue: Array<() => void> = []

  constructor(
    private readonly max: number,
    private readonly queueLimit = 20,
  ) {}

  /** 在限流保护下执行任务；队列已满时抛 429 */
  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.running >= this.max && this.queue.length >= this.queueLimit) {
      throw new HttpException('服务器正在处理较多上传，请稍后再试', HttpStatus.TOO_MANY_REQUESTS)
    }

    if (this.running >= this.max) {
      // 排队等待空位
      await new Promise<void>((resolve) => this.queue.push(resolve))
    }

    this.running++
    try {
      return await task()
    } finally {
      this.running--
      const next = this.queue.shift()
      if (next) next()
    }
  }

  get stats() {
    return { running: this.running, queued: this.queue.length, max: this.max }
  }
}
