import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { Request } from 'express'

// 静态资源（照片 / 缩略图 / 头像）的访问守卫。
// 默认情况下 useStaticAssets 直接由 express.static 返回磁盘文件，完全不经过 Nest 管道，
// 任何人只要拿到 URL 就能访问全部家庭照片。这里让 express.static 在 next() 之前
// 先经过 Nest 守卫：无 token 或 token 非法一律拒绝。
//
// 浏览器 <img src> 无法自定义 Authorization 头，因此额外支持 ?token=<jwt> 查询参数，
// 由前端在生成图片地址时追加。
@Injectable()
export class StaticAuthGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>()
    const token = this.extractToken(req)
    if (!token) throw new UnauthorizedException('未登录，无法访问该资源')

    try {
      req.user = await this.jwtService.verifyAsync(token)
      return true
    } catch {
      throw new UnauthorizedException('Token 无效或已过期')
    }
  }

  private extractToken(req: Request): string | undefined {
    const [type, bearer] = (req.headers.authorization || '').split(' ')
    if (type === 'Bearer' && bearer) return bearer

    // 图片场景：/uploads/xxx.jpg?token=...
    const queryToken = req.query?.token
    if (typeof queryToken === 'string' && queryToken) return queryToken

    return undefined
  }
}
