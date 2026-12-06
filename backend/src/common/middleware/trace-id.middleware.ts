import { Injectable, NestMiddleware } from '@nestjs/common'
import { randomUUID } from 'crypto'
import { Request, Response, NextFunction } from 'express'

// 为每个请求生成 traceId，写入 req 并通过响应头回传，
// 便于把「一次请求」与「操作日志 / 错误」关联起来。
@Injectable()
export class TraceIdMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    const traceId = randomUUID()
    ;(req as any).traceId = traceId
    res.setHeader('X-Trace-Id', traceId)
    next()
  }
}
