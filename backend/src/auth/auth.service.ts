import { Injectable, UnauthorizedException, BadRequestException, ConflictException } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import * as bcrypt from 'bcrypt'
import { User } from '@users/entities/user.entity'
import { RegisterDto, LoginDto, ForgotPasswordDto, ResetPasswordDto, ChangePasswordDto } from './dto/auth.dto'
import { randomUUID } from 'crypto'

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    private jwtService: JwtService,
  ) {}

  async validateUser(identifier: string, password: string): Promise<any> {
    const user = await this.usersRepository.findOne({
      where: [
        { username: identifier },
        { email: identifier },
      ],
    })
    if (user && await bcrypt.compare(password, user.passwordHash)) {  // 自动进行password的hash值转换并和后对面的hash值进行比较
      const { passwordHash: _, ...result } = user as any
      return result
    }
    return null
  }

  async login(identifier: string, password: string) {
    const user = await this.validateUser(identifier, password)
    if (!user) throw new UnauthorizedException('用户名或密码错误')

    // ver 用于让旧 token 失效（成员变更/踢下线时递增 tokenVersion）
    const payload = {
      sub: user.id,
      username: user.username,
      role: user.role,
      ver: user.tokenVersion ?? 0,
    }
    const accessToken = this.jwtService.sign(payload)

    return {
      access_token: accessToken,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        nickname: user.nickname,
        avatarUrl: user.avatarUrl,
        role: user.role,
        familyId: user.currentFamilyId || null,
      },
    }
  }

  async register(dto: RegisterDto) {
    // 前置查询只负责给友好提示；真正的唯一性由 users.username / users.email 的唯一索引保证。
    // 并发注册同一用户名时，两个请求都可能查不到，但后插入者会被索引拦下 → 映射为 409。
    const existing = await this.usersRepository.findOne({
      where: [{ username: dto.username }, { email: dto.email }],
    })
    if (existing) throw new ConflictException('用户名或邮箱已被注册')

    const passwordHash = await bcrypt.hash(dto.password, 10)
    const user = this.usersRepository.create({
      username: dto.username,
      email: dto.email,
      passwordHash,
      role: 'MEMBER',
    })
    let saved: User
    try {
      saved = await this.usersRepository.save(user)
    } catch (err: any) {
      if (String(err?.driverError?.code || err?.code || '').startsWith('SQLITE_CONSTRAINT_UNIQUE')) {
        throw new ConflictException('用户名或邮箱已被注册')
      }
      throw err
    }
    const { passwordHash: _, ...result } = saved as any
    // 注册后直接签发 token，与 login 返回结构一致（前端注册即自动登录）
    const accessToken = this.jwtService.sign({
      sub: result.id,
      username: result.username,
      role: result.role,
      ver: 0,
    })
    return {
      access_token: accessToken,
      user: {
        id: result.id,
        username: result.username,
        email: result.email,
        nickname: result.nickname,
        avatarUrl: result.avatarUrl,
        role: result.role,
        familyId: null,
      },
    }
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    const user = await this.usersRepository.findOne({ where: { email: dto.email } })
    if (!user) return { message: '如果邮箱存在，重置链接已发送' }

    const token = randomUUID()
    user.resetToken = token
    user.resetTokenExpires = new Date(Date.now() + 24 * 60 * 60 * 1000)
    await this.usersRepository.save(user)

    // TODO: 实际项目中应发送邮件，这里返回 token 供前端测试
    console.log(`🔑 Password reset token for ${user.email}: ${token}`)
    return { message: '重置链接已发送（查看后端日志获取 token）', token }
  }

  async resetPassword(dto: ResetPasswordDto) {
    const user = await this.usersRepository.findOne({
      where: { resetToken: dto.token },
    })
    if (!user || !user.resetTokenExpires || user.resetTokenExpires < new Date()) {
      throw new BadRequestException('重置链接无效或已过期')
    }

    const passwordHash = await bcrypt.hash(dto.password, 10)
    // reset token 必须一次性消费：把「token 仍等于提交值」写进 UPDATE 的 WHERE 条件，
    // 用 affected 判定谁抢到了这次消费。否则同一个 token 并发提交两次会双双成功（token 重放）。
    const res = await this.usersRepository
      .createQueryBuilder()
      .update(User)
      .set({ passwordHash, resetToken: null as any, resetTokenExpires: null as any })
      .where('id = :id AND reset_token = :token', { id: user.id, token: dto.token })
      .execute()

    if (!res.affected) throw new BadRequestException('重置链接无效或已过期')
    return { message: '密码重置成功' }
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.usersRepository.findOne({ where: { id: userId } })
    if (!user) throw new UnauthorizedException('用户不存在')

    const valid = await bcrypt.compare(dto.currentPassword, user.passwordHash)
    if (!valid) throw new BadRequestException('当前密码错误')

    // 只更新 password_hash 单列，避免整行 save 覆盖并发修改的昵称/头像
    const passwordHash = await bcrypt.hash(dto.newPassword, 10)
    await this.usersRepository.update({ id: userId }, { passwordHash })
    return { message: '密码已更新' }
  }
}
