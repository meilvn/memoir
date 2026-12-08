import { Controller, Post, Body, Req, UnauthorizedException } from '@nestjs/common'
import { Request } from 'express'
import { AuthService } from './auth.service'
import { Public } from '@common/decorators/public.decorator'
import { AuditLog } from '@common/decorators/audit-log.decorator'
import { LoginThrottleService } from '@common/security/login-throttle.service'
import { RegisterDto, LoginDto, ForgotPasswordDto, ResetPasswordDto } from './dto/auth.dto'

@Controller('auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    private throttle: LoginThrottleService,
  ) {}

  @Post('register')
  @Public()
  @AuditLog('auth', 'register')
  async register(@Body() dto: RegisterDto) {
    return this.authService.register(dto)
  }

  @Post('login')
  @Public()
  @AuditLog('auth', 'login')
  async login(@Body() dto: LoginDto, @Req() req: Request) {
    const ip = this.clientIp(req)
    // 先检查是否已锁定，再校验密码，避免锁定期内继续消耗 bcrypt 计算
    this.throttle.assertNotLocked(dto.identifier, ip)

    try {
      const result = await this.authService.login(dto.identifier, dto.password)
      this.throttle.recordSuccess(dto.identifier, ip)
      return result
    } catch (e) {
      if (e instanceof UnauthorizedException) {
        this.throttle.recordFailure(dto.identifier, ip)
        const left = this.throttle.remaining(dto.identifier, ip)
        // 剩余次数不足时提示，避免用户盲目重试
        const suffix = left > 0 && left <= 2 ? `，还可尝试 ${left} 次` : ''
        throw new UnauthorizedException(`用户名或密码错误${suffix}`)
      }
      throw e
    }
  }

  @Post('forgot-password')
  @Public()
  @AuditLog('auth', 'forgot_password')
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto)
  }

  @Post('reset-password')
  @Public()
  @AuditLog('auth', 'reset_password')
  async resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto)
  }

  /** 取真实客户端 IP，兼容反向代理 */
  private clientIp(req: Request): string {
    const fwd = req.headers['x-forwarded-for']
    if (typeof fwd === 'string' && fwd) return fwd.split(',')[0].trim()
    return req.ip || req.socket?.remoteAddress || 'unknown'
  }
}
