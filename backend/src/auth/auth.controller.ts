import { Controller, Post, Body } from '@nestjs/common'
import { AuthService } from './auth.service'
import { Public } from '@common/decorators/public.decorator'
import { AuditLog } from '@common/decorators/audit-log.decorator'
import { RegisterDto, LoginDto, ForgotPasswordDto, ResetPasswordDto } from './dto/auth.dto'

@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @Post('register')
  @Public()
  @AuditLog('auth', 'register')
  async register(@Body() dto: RegisterDto) {
    return this.authService.register(dto)
  }

  @Post('login')
  @Public()
  @AuditLog('auth', 'login')
  async login(@Body() dto: LoginDto) {
    return this.authService.login(dto.identifier, dto.password)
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
}
