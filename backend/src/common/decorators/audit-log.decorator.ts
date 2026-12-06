import { SetMetadata } from '@nestjs/common'

export const AUDIT_LOG_KEY = 'audit_log'

export interface AuditLogMeta {
  module: string
  action: string
}

// 标注在写操作方法上：全局拦截器读取该元数据决定是否记录审计日志。
// GET 等只读操作不标注 → 不记录。
export const AuditLog = (module: string, action: string) =>
  SetMetadata(AUDIT_LOG_KEY, { module, action })
