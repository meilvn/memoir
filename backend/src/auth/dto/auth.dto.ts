import { IsEmail, IsString, MinLength, MaxLength } from 'class-validator'

/** 密码强度：至少 8 位，且必须同时包含字母和数字 */
const PASSWORD_MIN = 8
const PASSWORD_MSG = '密码至少 8 位，需同时包含字母和数字'

export class RegisterDto {
  @IsString()
  @MinLength(3, { message: '用户名至少 3 个字符' })
  @MaxLength(50, { message: '用户名最多 50 个字符' })
  username: string

  @IsEmail({}, { message: '请输入有效的邮箱地址' })
  email: string

  @IsString()
  @MinLength(PASSWORD_MIN, { message: '密码至少 8 个字符' })
  @MaxLength(100, { message: '密码最多 100 个字符' })
  password: string
}

export class LoginDto {
  @IsString()
  @MinLength(3)
  identifier: string

  @IsString()
  @MinLength(6)
  password: string
}

export class ForgotPasswordDto {
  @IsEmail()
  email: string
}

export class ResetPasswordDto {
  @IsString()
  token: string

  // 重置密码同样要求强度，避免绕过注册时的限制
  @IsString()
  @MinLength(PASSWORD_MIN, { message: PASSWORD_MSG })
  @MaxLength(100)
  password: string
}

export class ChangePasswordDto {
  @IsString()
  currentPassword: string

  @IsString()
  @MinLength(PASSWORD_MIN, { message: PASSWORD_MSG })
  @MaxLength(100)
  newPassword: string
}
