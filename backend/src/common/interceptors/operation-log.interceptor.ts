import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  HttpException,
  Logger,
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { Observable } from 'rxjs'
import { tap, catchError, throwError } from 'rxjs'
import { AUDIT_LOG_KEY, AuditLogMeta } from '../decorators/audit-log.decorator'
import { OperationLogService } from '@logs/operation-log.service'

const SENSITIVE_KEYS = /password|token|secret|authorization|currentPassword|newPassword/i
const BODY_MAX_CHARS = 4000

@Injectable()
export class OperationLogInterceptor implements NestInterceptor {
  private readonly logger = new Logger(OperationLogInterceptor.name)

  constructor(
    private reflector: Reflector,
    private operationLogService: OperationLogService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const meta = this.reflector.getAllAndOverride<AuditLogMeta>(AUDIT_LOG_KEY, [
      context.getHandler(),
      context.getClass(),
    ])
    // 未标注的请求（如 GET 只读）直接放行，不记录
    if (!meta) return next.handle()

    const http = context.switchToHttp()
    const req = http.getRequest()
    const res = http.getResponse()
    const user = req.user
    const startedAt = Date.now()

    const base = {
      userId: user?.sub,
      username: user?.username,
      module: meta.module,
      action: meta.action,
      method: req.method,
      path: req.originalUrl || req.url,
      targetId: this.firstId(req.params),
      requestBody: this.sanitizeBody(req.body),
      ip: this.getClientIp(req),
      userAgent: req.headers['user-agent'] || null,
      traceId: req.traceId || null,
    }

    return next.handle().pipe(
      tap((data) => {
        this.write({
          ...base,
          success: true,
          statusCode: res.statusCode,
          // 创建/登录等响应里通常带 id 与 username，优先取响应值
          targetId: data?.id || data?.user?.id || base.targetId,
          username: data?.username || data?.user?.username || base.username,
        })
      }),
      catchError((err) => {
        // 标记已记录，避免全局过滤器重复记录同一条失败
        req._auditLogged = true
        const statusCode = err instanceof HttpException ? err.getStatus() : 500
        this.write({
          ...base,
          success: false,
          statusCode,
          errorMessage: this.extractMessage(err),
        })
        return throwError(() => err)
      }),
    )
  }

  // 审计写入失败只打日志，绝不影响业务响应
  private write(log: Parameters<OperationLogService['create']>[0]) {
    this.operationLogService
      .create({ ...log, ip: log.ip || null, userAgent: log.userAgent || null })
      .catch((e) => this.logger.error(`操作日志写入失败: ${e?.message}`, e?.stack))
  }

  private firstId(params: Record<string, any> = {}): string | null {
    return params.id || params.albumId || params.mediaId || params.userId || null
  }

  private getClientIp(req: any): string | null {
    const fwd = req.headers['x-forwarded-for']
    if (typeof fwd === 'string' && fwd) return fwd.split(',')[0].trim()
    return req.ip || req.connection?.remoteAddress || null
  }

  private sanitizeBody(body: any): string | null {
    if (body === undefined || body === null) return null
    const cleaned = this.sanitize(body)
    try {
      let str = JSON.stringify(cleaned)
      if (str.length > BODY_MAX_CHARS) str = str.slice(0, BODY_MAX_CHARS) + '…[truncated]'
      return str
    } catch {
      return null
    }
  }

  private sanitize(value: any): any {
    if (value === null || typeof value !== 'object') return value
    if (Array.isArray(value)) return value.map((v) => this.sanitize(v))
    const out: Record<string, any> = {}
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEYS.test(k)) {
        out[k] = '[REDACTED]'
      } else {
        out[k] = this.sanitize(v)
      }
    }
    return out
  }

  private extractMessage(err: any): string {
    let msg = ''
    if (err instanceof HttpException) {
      const r = err.getResponse()
      msg = typeof r === 'string' ? r : (r as any)?.message
    }
    if (!msg) msg = err?.message || '未知错误'
    if (Array.isArray(msg)) msg = msg.join('; ')
    return String(msg).slice(0, 500)
  }
}
