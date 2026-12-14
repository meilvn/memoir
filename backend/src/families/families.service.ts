import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Logger,
} from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository, DataSource } from 'typeorm'
import { randomBytes } from 'crypto'
import { Family } from './entities/family.entity'
import { FamilyMember, FamilyRole } from './entities/family-member.entity'
import { User } from '@users/entities/user.entity'
import { Media } from '@media/entities/media.entity'
import { Album } from '@albums/entities/album.entity'
import { CreateFamilyDto, UpdateFamilyDto } from './dto/family.dto'

@Injectable()
export class FamiliesService {
  private readonly logger = new Logger(FamiliesService.name)

  constructor(
    @InjectRepository(Family) private families: Repository<Family>,
    @InjectRepository(FamilyMember) private members: Repository<FamilyMember>,
    @InjectRepository(User) private users: Repository<User>,
    @InjectRepository(Media) private media: Repository<Media>,
    @InjectRepository(Album) private albums: Repository<Album>,
    private dataSource: DataSource,
  ) {}

  /** 列出所有家庭组及成员数 */
  async findAll() {
    const rows = await this.families.find({ order: { createdAt: 'ASC' } })
    const counts = await this.members
      .createQueryBuilder('m')
      .select('m.family_id', 'familyId')
      .addSelect('COUNT(*)', 'count')
      .groupBy('m.family_id')
      .getRawMany()

    const countMap = new Map(counts.map((c) => [c.familyId, Number(c.count)]))
    return rows.map((f) => ({ ...f, memberCount: countMap.get(f.id) || 0 }))
  }

  async findOne(id: string) {
    const family = await this.families.findOne({ where: { id } })
    if (!family) throw new NotFoundException('家庭组不存在')
    return family
  }

  /** 组内成员详情（含用户基础信息） */
  async listMembers(familyId: string) {
    await this.findOne(familyId)
    // 用 addSelect 的别名必须是原始列名，否则 SQLite 会原样返回占位字符串。
    // 用 innerJoin 过滤掉用户已被删除的孤儿成员记录。
    const rows = await this.members
      .createQueryBuilder('m')
      .innerJoin(User, 'u', 'u.id = m.user_id')
      .select('m.id', 'id')
      .addSelect('m.user_id', 'userId')
      .addSelect('m.role', 'role')
      .addSelect('m.joined_at', 'joinedAt')
      .addSelect('u.username', 'username')
      .addSelect('u.nickname', 'nickname')
      .addSelect('u.avatar_url', 'avatarUrl')
      .where('m.family_id = :familyId', { familyId })
      .orderBy('m.joined_at', 'ASC')
      .getRawMany()
    return rows
  }

  /** 我所在的家庭组及成员；未加入或组已解散时返回空 */
  async getMyFamily(userId: string) {
    const user = await this.users.findOne({
      where: { id: userId },
      select: { id: true, currentFamilyId: true },
    })
    const familyId = user?.currentFamilyId
    if (!familyId) return { family: null, members: [] }

    const family = await this.families.findOne({ where: { id: familyId } })
    if (!family) return { family: null, members: [] }

    const members = await this.listMembers(familyId)
    return { family, members }
  }

  /** 生成/刷新当前家庭组邀请码（7 天有效，群主或管理员可操作） */
  async createInvite(userId: string, userRole?: string) {
    const user = await this.users.findOne({
      where: { id: userId },
      select: { id: true, currentFamilyId: true },
    })
    if (!user?.currentFamilyId) {
      throw new BadRequestException('你还没有加入任何家庭组')
    }
    const family = await this.findOne(user.currentFamilyId)
    if (family.ownerId !== userId && userRole !== 'ADMIN') {
      throw new ForbiddenException('只有家庭组创建者或管理员可生成邀请码')
    }

    // 易读字符集：去掉易混淆的 0/O/1/I
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
    const bytes = randomBytes(8)
    let code = ''
    for (let i = 0; i < 8; i++) code += alphabet[bytes[i] % alphabet.length]

    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    await this.families.update(
      { id: family.id },
      { inviteCode: code, inviteExpiresAt: expiresAt },
    )
    this.logger.log(`家庭组 ${family.name} 生成邀请码，有效期至 ${expiresAt.toISOString()}`)
    return { familyId: family.id, familyName: family.name, inviteCode: code, inviteExpiresAt: expiresAt }
  }

  /** 凭邀请码一键加入家庭组（不踢下线，AuthGuard 实时查库即刻生效） */
  async joinByInviteCode(rawCode: string, userId: string) {
    const code = String(rawCode || '').trim().toUpperCase()
    if (!code) throw new BadRequestException('请输入邀请码')

    const family = await this.families.findOne({ where: { inviteCode: code } })
    if (!family || !family.inviteExpiresAt || new Date(family.inviteExpiresAt).getTime() < Date.now()) {
      throw new BadRequestException('邀请码无效或已过期，请向家人重新获取')
    }

    const user = await this.users.findOne({
      where: { id: userId },
      select: { id: true, currentFamilyId: true },
    })
    if (!user) throw new NotFoundException('用户不存在')
    if (user.currentFamilyId === family.id) {
      return { familyId: family.id, familyName: family.name, alreadyMember: true }
    }
    if (user.currentFamilyId) {
      throw new ConflictException('你已经加入了其他家庭组，请先联系管理员退出原组')
    }

    await this.dataSource.transaction(async (tx) => {
      await tx.delete(FamilyMember, { familyId: family.id, userId })
      await tx.save(
        tx.create(FamilyMember, { familyId: family.id, userId, role: FamilyRole.MEMBER }),
      )
      await tx.update(User, { id: userId }, { currentFamilyId: family.id })
    })

    this.logger.log(`用户 ${userId} 通过邀请码加入家庭组 ${family.name}`)
    return { familyId: family.id, familyName: family.name, joined: true }
  }

  async create(dto: CreateFamilyDto, currentUserId: string) {
    const ownerId = dto.ownerId || currentUserId

    const owner = await this.users.findOne({ where: { id: ownerId } })
    if (!owner) throw new NotFoundException('指定的用户不存在')

    // 单组约束：owner 若已在其它组，先移出
    if (owner.currentFamilyId) {
      throw new ConflictException('该用户已属于其它家庭组')
    }

    return this.dataSource.transaction(async (tx) => {
      const family = await tx.save(tx.create(Family, { name: dto.name, ownerId }))

      await tx.save(
        tx.create(FamilyMember, {
          familyId: family.id,
          userId: ownerId,
          role: FamilyRole.OWNER,
        }),
      )
      await tx.update(User, { id: ownerId }, { currentFamilyId: family.id })

      this.logger.log(`创建家庭组 ${family.name} (${family.id})，owner=${ownerId}`)
      return family
    })
  }

  /**
   * 普通用户自助创建家庭组（不需要管理员）。
   * 单组约束：已在某个家庭组时先退出再建，避免误操作丢掉原来的共享照片。
   */
  async createSelf(dto: CreateFamilyDto, userId: string) {
    const name = String(dto?.name || '').trim()
    if (!name) throw new BadRequestException('请填写家庭组名称')

    const user = await this.users.findOne({
      where: { id: userId },
      select: { id: true, currentFamilyId: true },
    })
    if (!user) throw new NotFoundException('用户不存在')

    if (user.currentFamilyId) {
      const current = await this.families.findOne({ where: { id: user.currentFamilyId } })
      throw new ConflictException(
        `你已在「${current?.name || '某个家庭组'}」中，请先退出后再创建自己的家庭组`,
      )
    }

    return this.dataSource.transaction(async (tx) => {
      const family = await tx.save(tx.create(Family, { name, ownerId: userId }))
      await tx.save(
        tx.create(FamilyMember, {
          familyId: family.id,
          userId,
          role: FamilyRole.OWNER,
        }),
      )
      await tx.update(User, { id: userId }, { currentFamilyId: family.id })
      this.logger.log(`用户 ${userId} 自建家庭组 ${family.name} (${family.id})`)
      return family
    })
  }

  /**
   * 普通成员自助退出家庭组：其组内上传内容降为仅自己可见。
   * 创建者不能直接退出（避免出现无人负责的组），需管理员解散。
   */
  async leaveSelf(userId: string) {
    const user = await this.users.findOne({
      where: { id: userId },
      select: { id: true, currentFamilyId: true },
    })
    if (!user) throw new NotFoundException('用户不存在')
    if (!user.currentFamilyId) throw new BadRequestException('你还没有加入任何家庭组')

    const family = await this.findOne(user.currentFamilyId)
    if (family.ownerId === userId) {
      throw new BadRequestException('你是这个家庭组的创建者，不能直接退出；如需解散请联系管理员')
    }

    return this.dataSource.transaction(async (tx) => {
      await tx.delete(FamilyMember, { familyId: family.id, userId })
      await tx
        .createQueryBuilder()
        .update(User)
        .set({ currentFamilyId: () => 'NULL' })
        .where('id = :userId', { userId })
        .execute()

      await tx
        .createQueryBuilder()
        .update(Media)
        .set({ visibility: 'PRIVATE' })
        .where('uploaded_by = :userId AND family_id = :familyId', { userId, familyId: family.id })
        .execute()

      this.logger.log(`用户 ${userId} 主动退出家庭组 ${family.name}`)
      return { familyId: family.id, left: true }
    })
  }

  async update(id: string, dto: UpdateFamilyDto) {
    const family = await this.findOne(id)
    if (dto.name) family.name = dto.name
    return this.families.save(family)
  }

  /**
   * 把用户加入家庭组。
   * 若用户已在其它组，先移出旧组（单组约束），并使其旧 token 失效。
   */
  async addMember(familyId: string, userId: string) {
    const family = await this.findOne(familyId)

    const user = await this.users.findOne({ where: { id: userId } })
    if (!user) throw new NotFoundException('用户不存在')

    if (user.currentFamilyId === familyId) {
      throw new ConflictException('该用户已在此家庭组中')
    }

    return this.dataSource.transaction(async (tx) => {
      // 移出旧组
      if (user.currentFamilyId) {
        await tx.delete(FamilyMember, { familyId: user.currentFamilyId, userId })
      }

      // 清掉可能残留的同组记录，避免唯一约束冲突
      await tx.delete(FamilyMember, { familyId, userId })
      await tx.save(
        tx.create(FamilyMember, { familyId, userId, role: FamilyRole.MEMBER }),
      )

      // tokenVersion 自增，强制该用户重新登录以获得新的 familyId
      await tx
        .createQueryBuilder()
        .update(User)
        .set({
          currentFamilyId: familyId,
          tokenVersion: () => 'token_version + 1',
        })
        .where('id = :userId', { userId })
        .execute()

      this.logger.log(`用户 ${userId} 加入家庭组 ${family.name}`)
      return { familyId, userId }
    })
  }

  /**
   * 移出成员：其上传的媒体可见性降为 PRIVATE，避免继续被组内其他人看到。
   */
  async removeMember(familyId: string, userId: string) {
    const family = await this.findOne(familyId)
    const member = await this.members.findOne({ where: { familyId, userId } })
    if (!member) throw new NotFoundException('该用户不在此家庭组中')

    if (member.role === FamilyRole.OWNER && family.ownerId === userId) {
      throw new BadRequestException('不能移除家庭组创建者，请先转移所有权或解散家庭组')
    }

    const target = await this.users.findOne({ where: { id: userId }, select: { id: true, role: true } })

    return this.dataSource.transaction(async (tx) => {
      await tx.delete(FamilyMember, { familyId, userId })

      const patch: any = { currentFamilyId: () => 'NULL' }
      // 仅普通成员递增版本，管理员移出操作员自己时不踢下线
      if (target?.role !== 'ADMIN') patch.tokenVersion = () => 'token_version + 1'

      await tx.createQueryBuilder().update(User).set(patch).where('id = :userId', { userId }).execute()

      // 该用户在该组内上传的内容改为仅自己可见
      await tx
        .createQueryBuilder()
        .update(Media)
        .set({ visibility: 'PRIVATE' })
        .where('uploaded_by = :userId AND family_id = :familyId', { userId, familyId })
        .execute()

      this.logger.log(`用户 ${userId} 已移出家庭组 ${family.name}`)
      return { familyId, userId }
    })
  }

  /** 解散家庭组：成员全部解绑，媒体降为 PRIVATE */
  async remove(id: string) {
    const family = await this.findOne(id)
    const memberRows = await this.members.find({ where: { familyId: id } })

    return this.dataSource.transaction(async (tx) => {
      // 管理员（组外观察者）不递增版本，避免解散后把自己也踢下线。
      // 普通成员需重新登录，其 token 内的旧 familyId 才会失效。
      for (const m of memberRows) {
        await tx
          .createQueryBuilder()
          .update(User)
          .set({ currentFamilyId: () => 'NULL' })
          .where('id = :userId AND current_family_id = :familyId', { userId: m.userId, familyId: id })
          .execute()

        await tx
          .createQueryBuilder()
          .update(User)
          .set({ tokenVersion: () => 'token_version + 1' })
          .where('id = :userId AND role != :adminRole', { userId: m.userId, adminRole: 'ADMIN' })
          .execute()
      }

      await tx
        .createQueryBuilder()
        .update(Media)
        .set({ visibility: 'PRIVATE' })
        .where('family_id = :familyId', { familyId: id })
        .execute()

      await tx.delete(FamilyMember, { familyId: id })
      await tx.delete(Family, { id })

      this.logger.log(`家庭组 ${family.name} 已解散`)
      return { id }
    })
  }
}
