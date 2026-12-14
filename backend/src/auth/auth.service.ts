import { Injectable, OnModuleInit, UnauthorizedException, BadRequestException, ConflictException } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import * as bcrypt from 'bcrypt'
import { User } from '@users/entities/user.entity'
import { RegisterDto, LoginDto, ForgotPasswordDto, ResetPasswordDto, ChangePasswordDto } from './dto/auth.dto'
import { randomUUID } from 'crypto'

@Injectable()
export class AuthService implements OnModuleInit {
  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    private jwtService: JwtService,
  ) {}

  async onModuleInit() {
    await this.ensureDefaultAdmin()
  }

  /** 启动时确保内置管理员 admin / admin123 存在（已存在时不覆盖密码，仅确保角色为 ADMIN） */
  private async ensureDefaultAdmin() {
    try {
      const existing = await this.usersRepository.findOne({ where: { username: 'admin' } })
      if (existing) {
        if (existing.role !== 'ADMIN') {
          await this.usersRepository.update(existing.id, { role: 'ADMIN' })
        }
        return
      }
      const passwordHash = await bcrypt.hash('admin123', 10)
      const admin = this.usersRepository.create({
        username: 'admin',
        email: 'admin@memoir.local',
        nickname: '管理员',
        passwordHash,
        role: 'ADMIN',
      })
      await this.usersRepository.save(admin)
    } catch {
      // 并发初始化或唯一约束冲突时安全跳过
    }
  }

  async validateUser(identifier: string, password: string): Promise<any> {
    const user = await this.usersRepository.findOne({
      where: [
        { username: identifier },
        { email: identifier },
      ],
    })
    if (user && await bcrypt.compare(password, user.passwordHash)) {  // 自动进行password的hash值转换并和后对面的hash值进行比较
      // tokenVersion 必须保留：签发 JWT 时需要写入 ver，否则守卫比对失败
      const { passwordHash: _, resetToken, resetTokenExpires, ...result } = user as any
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
    this.assertPasswordStrength(dto.password)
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
    const { passwordHash: _, resetToken, resetTokenExpires, ...result } = saved as any
    // 注册后直接签发 token，与 login 返回结构一致（前端注册即自动登录）
    const accessToken = this.jwtService.sign({
      sub: result.id,
      username: result.username,
      role: result.role,
      ver: result.tokenVersion ?? 0,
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

    // 24 小时太长，缩短到 30 分钟
    const token = randomUUID()
    user.resetToken = token
    user.resetTokenExpires = new Date(Date.now() + 30 * 60 * 1000)
    await this.usersRepository.save(user)

    // token 只写入服务端日志，绝不返回给请求方。
    // 若在响应中返回，任何知道邮箱的人都能直接改密码，等同于越权。
    console.log(`[auth] 密码重置 token（邮箱 ${user.email}）：${token}`)
    return { message: '如果该邮箱已注册，重置链接已发送，请查看服务端日志' }
  }

  /** 密码强度：8 位以上且同时含字母与数字 */
  private assertPasswordStrength(password: string) {
    if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
      throw new BadRequestException('密码至少 8 位，需同时包含字母和数字')
    }
  }

  async resetPassword(dto: ResetPasswordDto) {
    this.assertPasswordStrength(dto.password)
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
    this.assertPasswordStrength(dto.newPassword)
    const user = await this.usersRepository.findOne({ where: { id: userId } })
    if (!user) throw new UnauthorizedException('用户不存在')

    const valid = await bcrypt.compare(dto.currentPassword, user.passwordHash)
    if (!valid) throw new BadRequestException('当前密码错误')

    // 只更新 password_hash 单列，避免整行 save 覆盖并发修改的昵称/头像。
    // 同时递增 tokenVersion，使其它设备上的旧 token 立即失效。
    const passwordHash = await bcrypt.hash(dto.newPassword, 10)
    await this.usersRepository
      .createQueryBuilder()
      .update(User)
      .set({ passwordHash, tokenVersion: () => 'token_version + 1' })
      .where('id = :userId', { userId })
      .execute()
    return { message: '密码已更新，请重新登录' }
  }
}
