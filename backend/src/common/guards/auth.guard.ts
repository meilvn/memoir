import { Injectable, CanActivate, ExecutionContext, UnauthorizedException } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { JwtService } from '@nestjs/jwt'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { IS_PUBLIC_KEY } from '../decorators/public.decorator'
import { User } from '@users/entities/user.entity'

/**
 * 校验 JWT，并从库里补全 role / familyId，使分组与角色变更即刻生效。
 * tokenVersion 不匹配则视为已失效（用于踢人下线）。
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private jwtService: JwtService,
    private reflector: Reflector,
    @InjectRepository(User) private usersRepo: Repository<User>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ])
    if (isPublic) return true

    const request = context.switchToHttp().getRequest()
    const token = this.extractToken(request)
    if (!token) throw new UnauthorizedException('未登录或登录已过期')

    let payload: any
    try {
      payload = await this.jwtService.verifyAsync(token)
    } catch {
      throw new UnauthorizedException('Token 无效或已过期')
    }

    // 以库为准补全身份，避免 token 内的旧角色/旧分组继续生效
    const user = await this.usersRepo.findOne({
      where: { id: payload.sub },
      select: { id: true, role: true, currentFamilyId: true, tokenVersion: true },
    })
    if (!user) throw new UnauthorizedException('账号不存在')

    // 版本不一致说明已被要求重新登录
    if ((payload.ver ?? 0) !== (user.tokenVersion ?? 0)) {
      throw new UnauthorizedException('登录已失效，请重新登录')
    }

    request.user = {
      ...payload,
      role: user.role,
      familyId: user.currentFamilyId || null,
    }
    return true
  }

  private extractToken(request: any): string | undefined {
    const [type, token] = request.headers.authorization?.split(' ') ?? []
    return type === 'Bearer' ? token : undefined
  }
}
