import { Injectable, CanActivate, ExecutionContext, UnauthorizedException } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { JwtService } from '@nestjs/jwt'
import { IS_PUBLIC_KEY } from '../decorators/public.decorator'

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private jwtService: JwtService, private reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ])
    if (isPublic) return true

    const request = context.switchToHttp().getRequest()
    const token = this.extractToken(request)

    if (!token) throw new UnauthorizedException('未登录或登录已过期')

    try {
      const payload = await this.jwtService.verifyAsync(token)  // 解析 token，进行JWT验证
      // JWT一般分为3部分：header、payload、signature。
      // 服务端获取authorization之后，通过密钥转换header和payload，生成signature，然后与中的signature进行比对，如果一致，则说明authorization是合法的。
      request.user = payload  // 将解析后的payload保存在request对象中（方便roles.guard.ts中获取并验证），包含了用户的身份信息和权限信息，是一个对象
      return true
    } catch {
      throw new UnauthorizedException('Token 无效或已过期')
    }
  }

  private extractToken(request: any): string | undefined {
    const [type, token] = request.headers.authorization?.split(' ') ?? []
    return type === 'Bearer' ? token : undefined
  }
}
