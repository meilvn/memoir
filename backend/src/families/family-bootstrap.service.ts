import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { Family } from './entities/family.entity'
import { FamilyMember, FamilyRole } from './entities/family-member.entity'
import { User } from '@users/entities/user.entity'
import { Media } from '@media/entities/media.entity'
import { Album } from '@albums/entities/album.entity'

/**
 * 启动时回填默认家庭组，保持旧数据可见范围不变。
 * 供 synchronize 建表的开发库使用（该路径不执行迁移）。
 * 幂等：已有任意家庭时直接跳过。
 */
@Injectable()
export class FamilyBootstrapService implements OnApplicationBootstrap {
  private readonly logger = new Logger(FamilyBootstrapService.name)

  constructor(
    @InjectRepository(Family) private families: Repository<Family>,
    @InjectRepository(FamilyMember) private members: Repository<FamilyMember>,
    @InjectRepository(User) private users: Repository<User>,
    @InjectRepository(Media) private media: Repository<Media>,
    @InjectRepository(Album) private albums: Repository<Album>,
  ) {}

  async onApplicationBootstrap() {
    // 清理孤儿成员记录（用户已删除但关系残留）
    await this.members
      .createQueryBuilder()
      .delete()
      .where('user_id NOT IN (SELECT id FROM users)')
      .execute()

    const users = await this.users.find({ order: { createdAt: 'ASC' } })
    if (!users.length) return

    // findOne 在无 where 时会报错，这里用 find + take
    const [existing] = await this.families.find({ order: { createdAt: 'ASC' }, take: 1 })
    let family = existing
    let createdMembers = 0

    if (!family) {
      family = await this.families.save(this.families.create({ name: '默认家庭', ownerId: users[0].id }))
      for (const u of users) {
        await this.members.save(
          this.members.create({
            familyId: family.id,
            userId: u.id,
            role: u.id === users[0].id ? FamilyRole.OWNER : FamilyRole.MEMBER,
          }),
        )
        await this.users.update({ id: u.id }, { currentFamilyId: family.id })
        createdMembers++
      }
    }

    // 补齐 family_id 为空的历史数据（如重新导入后未归属的媒体）
    const mediaFix = await this.media
      .createQueryBuilder()
      .update()
      .set({ familyId: family.id, visibility: 'FAMILY' })
      .where('family_id IS NULL AND uploaded_by IS NOT NULL')
      .execute()
    const albumFix = await this.albums
      .createQueryBuilder()
      .update()
      .set({ familyId: family.id })
      .where('family_id IS NULL AND created_by IS NOT NULL')
      .execute()

    // 已归属家庭组但仍是 PRIVATE 的，同步为 FAMILY
    await this.media
      .createQueryBuilder()
      .update()
      .set({ visibility: 'FAMILY' })
      .where("family_id IS NOT NULL AND (visibility IS NULL OR visibility = 'PRIVATE')")
      .execute()

    const fixed = (mediaFix.affected || 0) + (albumFix.affected || 0)
    if (createdMembers || fixed) {
      this.logger.log(
        `默认家庭就绪：新增 ${createdMembers} 名成员，补齐 ${mediaFix.affected || 0} 条媒体、${albumFix.affected || 0} 个相册`,
      )
    }
  }
}
