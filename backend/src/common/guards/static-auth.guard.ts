import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { Request } from 'express'
import { SignedUrlService } from '../signed-url/signed-url.service'

/**
 * 静态资源访问守卫，防止未登录直接读取照片。
 * 先验签名（?e=&s=），无签名再回退到 Bearer 头；不再接受 ?token=<jwt>。
 */
@Injectable()
export class StaticAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly signedUrl: SignedUrlService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>()

    const { e, s } = req.query as { e?: string; s?: string }
    if (e || s) {
      const ok = this.signedUrl.verify(req.path, e, s)
      if (!ok) throw new UnauthorizedException('图片链接已失效，请刷新页面')
      return true
    }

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
