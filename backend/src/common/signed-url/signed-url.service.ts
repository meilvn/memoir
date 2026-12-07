import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { createHmac, timingSafeEqual, randomUUID } from 'crypto'

/**
 * 静态资源签名 URL。
 *
 * 背景（为什么不用 `?token=<jwt>`）：
 *  JWT 是「全权、长期（7天）、与资源无关」的凭证。把它放进图片 URL 会带来三类风险：
 *   1. URL 会进入浏览器历史、Referer 头、反向代理 access.log、截图分享 —— 一旦泄露，
 *      泄露的不是"这张图"，而是该用户 7 天内的全部权限；
 *   2. 守卫只校验令牌有效性、不校验资源归属，把 URL 里的路径改成别的就能读任意照片；
 *   3. 有效期长，泄露窗口大。
 *
 * 改为「每张图单独签一张短票」：
 *   /thumbnails/a.jpg?e=<过期时间戳>&s=<HMAC(secret, 路径 + 过期时间)>
 *   - 签名绑定具体路径，A 图的签名无法用来读 B 图；
 *   - 默认 5 分钟过期，泄露后很快失效；
 *   - 不携带任何用户身份信息，天然与登录态解耦。
 *
 * 注意：签名只解决"URL 泄露"这一层威胁，不替代登录鉴权。
 * 签发签名本身仍然必须是登录用户调用的，否则任何人可自取签名。
 */
@Injectable()
export class SignedUrlService {
  private readonly logger = new Logger(SignedUrlService.name)
  private readonly secret: string
  // 签名有效期（秒）。5 分钟足够浏览器加载，又足够短。
  private readonly ttl = 300

  constructor(config: ConfigService) {
    // 与 JWT_SECRET 分开派生，避免签名密钥泄露直接等于登录凭证泄露
    const base = config.get<string>('JWT_SECRET') || 'family-memoir-dev-secret'
    this.secret = createHmac('sha256', base).update('signed-url-v1').digest('hex')
  }

  /** 规范化路径：只允许 /uploads/ 与 /thumbnails/ 开头，去掉查询串，防止签名被挪作他用 */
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

  /** 为单个路径生成签名查询串（不含 ?） */
  signPath(path: string): { path: string; query: string } | null {
    const clean = this.normalize(path)
    if (!clean) return null
    const exp = Math.floor(Date.now() / 1000) + this.ttl
    return { path: clean, query: `e=${exp}&s=${this.sign(clean, exp)}` }
  }

  /** 批量签名，供列表接口一次性返回（避免前端逐张请求） */
  signMany(paths: string[]): string[] {
    return paths.map((p) => {
      const signed = this.signPath(p)
      return signed ? `${signed.path}?${signed.query}` : p
    })
  }

  /** 校验签名：路径 + 过期时间 + HMAC 三者必须自洽 */
  verify(path: string, expRaw: unknown, sigRaw: unknown): boolean {
    const clean = this.normalize(path)
    if (!clean) return false

    const exp = Number(expRaw)
    const sig = typeof sigRaw === 'string' ? sigRaw : ''
    if (!Number.isFinite(exp) || !sig) return false

    // 过期校验放在最前面，避免为过期请求做无谓的 HMAC
    if (exp < Math.floor(Date.now() / 1000)) return false

    const expected = this.sign(clean, exp)
    const a = Buffer.from(sig)
    const b = Buffer.from(expected)
    // timingSafeEqual 要求等长，否则抛错
    if (a.length !== b.length) return false
    return timingSafeEqual(a, b)
  }
}
