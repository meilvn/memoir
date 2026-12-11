import { Injectable, ConflictException, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import * as bcrypt from 'bcrypt'
import { unlinkSync } from 'fs'
import { join } from 'path'
import { User } from '@users/entities/user.entity'
import { resolveDataDir } from '@common/utils/data-dir'
import { CreateUserDto, UpdateUserRoleDto, UpdateProfileDto, ChangePasswordDto } from '@users/dto/users.dto'

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
  ) {}

  async findAll() {
    const rows = await this.usersRepository.find({ order: { createdAt: 'DESC' } })
    return rows.map(({ passwordHash, resetToken, resetTokenExpires, tokenVersion, ...rest }: any) => rest)
  }

  async findOne(id: string) {
    const user = await this.usersRepository.findOne({ where: { id } })
    if (!user) throw new NotFoundException('用户不存在')
    // 剔除所有敏感字段，避免 resetToken 等经接口外泄
    const { passwordHash, resetToken, resetTokenExpires, tokenVersion, ...result } = user as any
    return result
  }

  async findMe(userId: string) {
    return this.findOne(userId)
  }

  async create(dto: CreateUserDto, currentUserId: string) {
    // 前置查询只为给出友好的 409 提示，真正的防重靠 users.username / users.email 的唯一索引。
    // 并发注册时两者可能都查不到，此时后插入者会被唯一索引拦下，
    // 由 AllExceptionsFilter 把 SQLITE_CONSTRAINT_UNIQUE 映射成 409，不会产生重复用户。
    const existing = await this.usersRepository.findOne({
      where: [{ username: dto.username }, { email: dto.email }],
    })
    if (existing) throw new ConflictException('用户名或邮箱已被注册')

    const passwordHash = await bcrypt.hash(dto.password, 10)
    const user = this.usersRepository.create({
      username: dto.username,
      email: dto.email,
      passwordHash,
      role: dto.role || 'MEMBER',
    })
    try {
      const saved = await this.usersRepository.save(user)
      const { passwordHash: _, resetToken, resetTokenExpires, tokenVersion, ...result } = saved as any
      return result
    } catch (err: any) {
      if (String(err?.driverError?.code || err?.code || '').startsWith('SQLITE_CONSTRAINT_UNIQUE')) {
        throw new ConflictException('用户名或邮箱已被注册')
      }
      throw err
    }
  }

  async updateRole(userId: string, dto: UpdateUserRoleDto) {
    // 只更新 role 这一列，而不是「读整行 -> 改字段 -> save 全列」。
    // 后者在并发下会互相覆盖其他字段（lost update），比如同时改角色和昵称，后保存者会把前者改回来。
    const res = await this.usersRepository.update({ id: userId }, { role: dto.role })
    if (!res.affected) throw new NotFoundException('用户不存在')
    return this.findOne(userId)
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    // 同上：按字段增量更新，未提交的字段不写入，避免覆盖其他请求的改动
    const patch: Partial<User> = {}
    if (dto.nickname !== undefined) patch.nickname = dto.nickname
    if (dto.avatarUrl !== undefined) patch.avatarUrl = dto.avatarUrl

    if (Object.keys(patch).length) {
      const res = await this.usersRepository.update({ id: userId }, patch)
      if (!res.affected) throw new NotFoundException('用户不存在')
    } else {
      await this.findOne(userId)
    }
    return this.findOne(userId)
  }

  async updateAvatar(userId: string, file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('请选择要上传的图片')
    const user = await this.usersRepository.findOne({ where: { id: userId } })
    if (!user) {
      // 用户不存在（如并发删除）时把刚上传的文件清掉，避免孤儿文件
      this.removeLocalAvatar(`/uploads/avatars/${file.filename}`)
      throw new NotFoundException('用户不存在')
    }

    const newUrl = `/uploads/avatars/${file.filename}`
    // 先写库、成功后再删旧文件：反过来的话，「删旧成功 + 写库失败」会让用户头像直接丢失。
    const res = await this.usersRepository.update({ id: userId }, { avatarUrl: newUrl })
    if (!res.affected) {
      this.removeLocalAvatar(newUrl)
      throw new NotFoundException('用户不存在')
    }
    this.removeLocalAvatar(user.avatarUrl)

    const saved = await this.usersRepository.findOne({ where: { id: userId } })
    const { passwordHash, ...result } = saved as any
    return result
  }

  // 仅清理本地上传的旧头像，外链头像不动
  private removeLocalAvatar(url?: string) {
    if (!url || !url.startsWith('/uploads/avatars/')) return
    try {
      unlinkSync(join(resolveDataDir(), url.replace(/^\//, '')))
    } catch {
      // 文件可能已不存在，忽略
    }
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    // 密码强度：8 位以上且同时含字母与数字
    if (dto.newPassword.length < 8 || !/[a-zA-Z]/.test(dto.newPassword) || !/\d/.test(dto.newPassword)) {
      throw new BadRequestException('密码至少 8 位，需同时包含字母和数字')
    }

    const user = await this.usersRepository.findOne({ where: { id: userId } })
    if (!user) throw new ForbiddenException('用户不存在')

    const valid = await bcrypt.compare(dto.currentPassword, user.passwordHash)
    if (!valid) throw new ForbiddenException('当前密码错误')

    // 只更新 password_hash 单列：避免并发修改昵称/头像时被整行回写覆盖。
    // 同时递增 tokenVersion，使其它设备上的旧 token 立即失效。
    const passwordHash = await bcrypt.hash(dto.newPassword, 10)
    const res = await this.usersRepository
      .createQueryBuilder()
      .update(User)
      .set({ passwordHash, tokenVersion: () => 'token_version + 1' })
      .where('id = :userId', { userId })
      .execute()
    if (!res.affected) throw new ForbiddenException('用户不存在')

    return this.findOne(userId)
  }

  async remove(userId: string) {
    const user = await this.usersRepository.findOne({ where: { id: userId } })
    if (!user) throw new NotFoundException('用户不存在')
    // 条件删除 + affected 判断：并发双删时第二次按幂等返回，不抛 EntityNotFound
    const res = await this.usersRepository.delete({ id: userId })
    if (!res.affected) return { message: '用户已删除' }
    // 同步清除家庭组成员关系，避免留下孤儿记录
    await this.usersRepository.manager.delete('family_members', { user_id: userId })
    this.removeLocalAvatar(user.avatarUrl)
    return { message: '用户已删除' }
  }
}
