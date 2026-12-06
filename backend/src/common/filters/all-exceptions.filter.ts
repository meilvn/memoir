import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
  ExecutionContext,
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { Request, Response } from 'express'
import { QueryFailedError } from 'typeorm'
import { MulterError } from 'multer'
import { AUDIT_LOG_KEY, AuditLogMeta } from '../decorators/audit-log.decorator'
import { OperationLogService } from '@logs/operation-log.service'

interface NormalizedError {
  statusCode: number
  message: string
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name)

  constructor(
    private reflector: Reflector,
    private operationLogService: OperationLogService,
  ) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp()
    const req = ctx.getRequest<Request>()
    const res = ctx.getResponse<Response>()
    const traceId = (req as any).traceId

    const { statusCode, message } = this.normalize(exception)

    // 记录被 guard / pipe 早期拒绝的写操作（拦截器还没机会执行）
    if (!(req as any)._auditLogged) {
      this.tryAuditRejected(exception, host, req, statusCode, message)
    }

    if (statusCode >= 500) {
      this.logger.error(
        `${req.method} ${req.originalUrl} -> ${statusCode}`,
        (exception as any)?.stack,
      )
    }

    res
      .setHeader('X-Trace-Id', traceId || '')
      .status(statusCode)
      .json({
        statusCode,
        message,
        timestamp: new Date().toISOString(),
        path: req.originalUrl || req.url,
        traceId: traceId || null,
      })
  }

  private normalize(exception: unknown): NormalizedError {
    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus()
      const resp = exception.getResponse()
      let message: any = typeof resp === 'string' ? resp : (resp as any)?.message
      if (Array.isArray(message)) message = message.join('; ')
      if (!message) message = exception.message
      return { statusCode, message }
    }

    if (exception instanceof QueryFailedError) {
      return this.mapTypeOrmError(exception)
    }

    if (exception instanceof MulterError) {
      if (exception.code === 'LIMIT_FILE_SIZE') {
        return { statusCode: HttpStatus.PAYLOAD_TOO_LARGE, message: '上传文件超过大小限制' }
      }
      return { statusCode: HttpStatus.BAD_REQUEST, message: exception.message || '上传失败' }
    }

    return { statusCode: HttpStatus.INTERNAL_SERVER_ERROR, message: '服务器内部错误' }
  }

  private mapTypeOrmError(err: QueryFailedError): NormalizedError {
    const code: string | undefined =
      (err as any).driverError?.code || (err as any).code
    if (!code) return { statusCode: HttpStatus.BAD_REQUEST, message: '数据操作失败' }

    if (code.startsWith('SQLITE_CONSTRAINT_UNIQUE')) {
      return { statusCode: HttpStatus.CONFLICT, message: '数据已存在，请勿重复提交' }
    }
    if (code.startsWith('SQLITE_CONSTRAINT_FOREIGNKEY')) {
      return { statusCode: HttpStatus.BAD_REQUEST, message: '关联数据不存在或已被引用' }
    }
    if (
      code.startsWith('SQLITE_CONSTRAINT_NOTNULL') ||
      code.startsWith('SQLITE_CONSTRAINT_CHECK')
    ) {
      return { statusCode: HttpStatus.BAD_REQUEST, message: '提交的数据不完整或不合法' }
    }
    if (code.startsWith('SQLITE_CONSTRAINT')) {
      return { statusCode: HttpStatus.CONFLICT, message: '数据约束冲突，请检查输入' }
    }
    return { statusCode: HttpStatus.BAD_REQUEST, message: '数据操作失败' }
  }

  private tryAuditRejected(
    exception: unknown,
    host: ArgumentsHost,
    req: Request,
    statusCode: number,
    message: string,
  ) {
    const handler = (host as unknown as ExecutionContext).getHandler?.()
    const cls = (host as unknown as ExecutionContext).getClass?.()
    if (!handler) return
    const meta = this.reflector.getAllAndOverride<AuditLogMeta>(AUDIT_LOG_KEY, [handler, cls])
    if (!meta) return

    const user = (req as any).user
    const params = (req.params || {}) as Record<string, string>
    this.operationLogService
      .create({
        userId: user?.sub,
        username: user?.username,
        module: meta.module,
        action: meta.action,
        method: req.method,
        path: req.originalUrl || req.url,
        targetId: params.id || params.albumId || null,
        success: false,
        statusCode,
        errorMessage: message.slice(0, 500),
        ip: this.getClientIp(req),
        userAgent: req.headers['user-agent'] || null,
        traceId: (req as any).traceId || null,
      })
      .catch((e) => this.logger.error(`审计（拒绝）写入失败: ${e?.message}`, e?.stack))
  }

  private getClientIp(req: Request): string | null {
    const fwd = req.headers['x-forwarded-for']
    if (typeof fwd === 'string' && fwd) return fwd.split(',')[0].trim()
    return req.ip || null
  }
}
