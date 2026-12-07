import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { Request } from 'express'
import { SignedUrlService } from '../signed-url/signed-url.service'

/**
 * 静态资源（照片 / 缩略图 / 头像）的访问守卫。
 *
 * 默认情况下 useStaticAssets 直接由 express.static 返回磁盘文件，完全不经过 Nest 管道，
 * 任何人只要拿到 URL 就能访问全部家庭照片。这里让 express.static 在 next() 之前先过守卫。
 *
 * 鉴权方式（二选一）：
 *  1. 签名 URL：?e=<过期时间戳>&s=<HMAC>  —— 默认路径，浏览器 <img>/<video> 用；
 *  2. Bearer 头：Authorization: Bearer <jwt> —— 兼容 fetch/axios 直接取图、以及调试。
 *
 * 不再接受 ?token=<jwt>：JWT 是全权、长期、与资源无关的凭证，放进 URL 一旦泄露
 * 就等于泄露该用户 7 天内的全部权限，且无法限制到具体某个文件。
 */
@Injectable()
export class StaticAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly signedUrl: SignedUrlService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>()

    // ① 优先走签名校验：只证明"这个路径在一段时间内可读"，不携带任何用户身份
    const { e, s } = req.query as { e?: string; s?: string }
    if (e || s) {
      const ok = this.signedUrl.verify(req.path, e, s)
      if (!ok) throw new UnauthorizedException('图片链接已失效，请刷新页面')
      return true
    }

    // ② 回退到 Bearer：用于带了 Authorization 头的程序化访问
    const bearer = this.extractBearer(req)
    if (!bearer) throw new UnauthorizedException('未登录，无法访问该资源')

    try {
      req.user = await this.jwtService.verifyAsync(bearer)
      return true
    } catch {
      throw new UnauthorizedException('Token 无效或已过期')
    }
  }

  private extractBearer(req: Request): string | undefined {
    const [type, bearer] = (req.headers.authorization || '').split(' ')
    return type === 'Bearer' && bearer ? bearer : undefined
  }
}
