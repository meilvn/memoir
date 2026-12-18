import { Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { createHmac, timingSafeEqual } from 'crypto'

/**
 * 静态资源签名 URL：替代 ?token=<jwt>。
 * 每条 URL 带 e=过期时间 & s=HMAC(路径+e)，签名绑定具体路径，默认 5 分钟有效。
 */
@Injectable()
export class SignedUrlService {
  private readonly secret: string
  // 画廊使用 loading=lazy，页面停留较久后滚动才真正请求图片；
  // 5 分钟过短会导致下面的卡片拿到过期签名全部 401，这里放宽到 12 小时。
  private readonly ttl = 12 * 60 * 60

  constructor(config: ConfigService) {
    // 从 JWT_SECRET 派生独立密钥，与登录令牌隔离
    const base = config.get<string>('JWT_SECRET') || 'family-memoir-dev-secret'
    this.secret = createHmac('sha256', base).update('signed-url-v1').digest('hex')
  }

  /** 规范化路径：仅允许 /uploads、/thumbnails 开头，拒绝 .. 穿越 */
  private normalize(path: string): string | null {
    if (!path || typeof path !== 'string') return null
    const clean = path.split('?')[0].trim()
    if (!clean.startsWith('/uploads/') && !clean.startsWith('/thumbnails/')) return null
    // 拒绝 .. 穿越
    if (clean.includes('..')) return null
    return clean
  }

  private sign(path: string, exp: number): string {
    return createHmac('sha256', this.secret)
      .update(`${path}|${exp}`)
      .digest('base64url')
  }

  /** 生成签名查询串（不含 ?） */
  signPath(path: string): { path: string; query: string } | null {
    const clean = this.normalize(path)
    if (!clean) return null
    const exp = Math.floor(Date.now() / 1000) + this.ttl
    return { path: clean, query: `e=${exp}&s=${this.sign(clean, exp)}` }
  }

  /** 批量签名 */
  signMany(paths: string[]): string[] {
    return paths.map((p) => {
      const signed = this.signPath(p)
      return signed ? `${signed.path}?${signed.query}` : p
    })
  }

  /** 校验签名：路径 + 过期时间 + HMAC 需同时匹配 */
  verify(path: string, expRaw: unknown, sigRaw: unknown): boolean {
    const clean = this.normalize(path)
    if (!clean) return false

    const exp = Number(expRaw)
    const sig = typeof sigRaw === 'string' ? sigRaw : ''
    if (!Number.isFinite(exp) || !sig) return false

    if (exp < Math.floor(Date.now() / 1000)) return false

    const expected = this.sign(clean, exp)
    const a = Buffer.from(sig)
    const b = Buffer.from(expected)
    // timingSafeEqual 要求等长
    if (a.length !== b.length) return false
    return timingSafeEqual(a, b)
  }
}
