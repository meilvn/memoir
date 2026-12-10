import 'reflect-metadata'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common'
import { DataSource } from 'typeorm'
import { User } from '@users/entities/user.entity'
import { Media } from '@media/entities/media.entity'
import { Note } from '@notes/entities/note.entity'
import { MediaComment } from '@notes/entities/media-comment.entity'
import { Album } from '@albums/entities/album.entity'
import { AlbumMedia } from '@albums/entities/album-media.entity'
import { Family } from '@families/entities/family.entity'
import { FamilyMember } from '@families/entities/family-member.entity'
import { OperationLog } from '@logs/operation-log.entity'
import { FamiliesService } from '@families/families.service'
import { NotesService } from '@notes/notes.service'
import { MediaService } from '@media/media.service'
import { AddInvitesAndComments1797600000000 } from '../src/migrations/1797600000000-AddInvitesAndComments'

describe('Phase 2 家庭协作温度：邀请码 + 故事接龙留言 + 年度回忆报告', () => {
  let ds: DataSource
  let familiesService: FamiliesService
  let notesService: NotesService
  let mediaService: MediaService

  const owner = { sub: 'u-owner', role: 'MEMBER', familyId: 'f-1' }
  const member = { sub: 'u-member', role: 'MEMBER', familyId: 'f-1' }
  const outsider = { sub: 'u-outsider', role: 'MEMBER', familyId: null as string | null }
  const admin = { sub: 'u-admin', role: 'ADMIN', familyId: 'f-1' }

  beforeEach(async () => {
    ds = new DataSource({
      type: 'better-sqlite3' as any,
      database: ':memory:',
      entities: [User, Media, Note, MediaComment, Album, AlbumMedia, Family, FamilyMember, OperationLog],
      synchronize: true,
    })
    await ds.initialize()

    await ds.manager.insert(Family, {
      id: 'f-1',
      name: '林家记忆馆',
      ownerId: owner.sub,
    })
    await ds.manager.insert(User, [
      {
        id: owner.sub,
        username: 'dad',
        nickname: '老爸',
        email: 'dad@example.com',
        passwordHash: 'h',
        role: 'MEMBER',
        currentFamilyId: 'f-1',
      },
      {
        id: member.sub,
        username: 'mom',
        nickname: '老妈',
        email: 'mom@example.com',
        passwordHash: 'h',
        role: 'MEMBER',
        currentFamilyId: 'f-1',
      },
      {
        id: outsider.sub,
        username: 'sister',
        nickname: '妹妹',
        email: 'sister@example.com',
        passwordHash: 'h',
        role: 'MEMBER',
        currentFamilyId: null,
      },
      {
        id: admin.sub,
        username: 'admin',
        nickname: '管理员',
        email: 'admin@example.com',
        passwordHash: 'h',
        role: 'ADMIN',
        currentFamilyId: 'f-1',
      },
    ])
    await ds.manager.insert(FamilyMember, [
      { familyId: 'f-1', userId: owner.sub, role: 'OWNER' },
      { familyId: 'f-1', userId: member.sub, role: 'MEMBER' },
    ])

    familiesService = new FamiliesService(
      ds.getRepository(Family),
      ds.getRepository(FamilyMember),
      ds.getRepository(User),
      ds.getRepository(Media),
      ds.getRepository(Album),
      ds,
    )
    notesService = new NotesService(
      ds.getRepository(Note),
      ds.getRepository(Media),
      ds.getRepository(MediaComment),
    )
    mediaService = new MediaService(ds.getRepository(Media), { enqueueTag: () => {} } as any)
  })

  afterEach(async () => {
    if (ds?.isInitialized) await ds.destroy()
  })

  it('AddInvitesAndComments 迁移在已有表上重复执行幂等不报错', async () => {
    const mig = new AddInvitesAndComments1797600000000()
    const qr = ds.createQueryRunner()
    try {
      await expect(mig.up(qr)).resolves.toBeUndefined()
      await expect(mig.up(qr)).resolves.toBeUndefined()
    } finally {
      await qr.release()
    }
  })

  it('群主可生成邀请码，普通成员无权生成；新成员凭有效邀请码加入并立即生效', async () => {
    await expect(familiesService.createInvite(member.sub, 'MEMBER')).rejects.toBeInstanceOf(
      ForbiddenException,
    )

    const invite = await familiesService.createInvite(owner.sub, 'MEMBER')
    expect(invite.inviteCode).toHaveLength(8)
    expect(invite.familyName).toBe('林家记忆馆')

    // 无效码报错
    await expect(familiesService.joinByInviteCode('INVALID9', outsider.sub)).rejects.toBeInstanceOf(
      BadRequestException,
    )

    // 有效码加入（支持小写输入）
    const joined = await familiesService.joinByInviteCode(
      invite.inviteCode.toLowerCase(),
      outsider.sub,
    )
    expect(joined.familyId).toBe('f-1')
    expect(joined.joined).toBe(true)

    const updatedUser = await ds.getRepository(User).findOneBy({ id: outsider.sub })
    expect(updatedUser?.currentFamilyId).toBe('f-1')

    // 过期码被拒绝
    await ds.getRepository(Family).update(
      { id: 'f-1' },
      { inviteExpiresAt: new Date(Date.now() - 60_000) },
    )
    await ds.manager.insert(User, {
      id: 'u-late',
      username: 'late',
      email: 'late@example.com',
      passwordHash: 'h',
      role: 'MEMBER',
    })
    await expect(
      familiesService.joinByInviteCode(invite.inviteCode, 'u-late'),
    ).rejects.toBeInstanceOf(BadRequestException)

    // 已在另一家庭组的成员不能直接覆盖加入
    await ds.manager.insert(Family, { id: 'f-2', name: '外婆家', ownerId: 'u-late' })
    await ds.getRepository(User).update({ id: 'u-late' }, { currentFamilyId: 'f-2' })
    await ds.getRepository(Family).update(
      { id: 'f-1' },
      { inviteExpiresAt: new Date(Date.now() + 3600_000) },
    )
    await expect(
      familiesService.joinByInviteCode(invite.inviteCode, 'u-late'),
    ).rejects.toBeInstanceOf(ConflictException)
  })

  it('家人故事接龙留言支持发表、按时间顺序展示、作者与管理员可删、他人不可删', async () => {
    const media = await ds.manager.save(
      Media,
      ds.manager.create(Media, {
        id: 'm-story',
        filename: 'picnic.jpg',
        originalPath: '/uploads/2025/04/01/picnic.jpg',
        thumbnailPath: '/thumbnails/2025/04/01/picnic.jpg',
        mediaType: 'PHOTO',
        width: 1200,
        height: 800,
        takenAt: new Date('2025-04-01T08:00:00Z'),
        year: 2025,
        month: 4,
        day: 1,
        uploadedBy: owner.sub,
        familyId: 'f-1',
        visibility: 'FAMILY',
      }),
    )

    const c1 = await notesService.addComment(media.id, owner, '那天风很大，风筝飞到了树梢上！')
    const c2 = await notesService.addComment(media.id, member, '哈哈是的，我还拍了视频')
    expect(c1.author.nickname).toBe('老爸')
    expect(c2.author.nickname).toBe('老妈')

    const list = await notesService.listComments(media.id, owner)
    expect(list).toHaveLength(2)
    expect(list[0].content).toContain('风筝')

    // 别人不能删老妈的留言
    await expect(notesService.removeComment(c2.id, owner)).rejects.toBeInstanceOf(
      ForbiddenException,
    )
    // 作者本人可删
    await expect(notesService.removeComment(c2.id, member)).resolves.toEqual({ deleted: true })
    // 管理员可删任意留言
    await expect(notesService.removeComment(c1.id, admin)).resolves.toEqual({ deleted: true })
    expect(await notesService.listComments(media.id, owner)).toHaveLength(0)
  })

  it('年度回忆报告按年份聚合数据、精选故事与九宫格，并排除回收站媒体', async () => {
    await ds.manager.save(Media, [
      ds.manager.create(Media, {
        id: 'm-2025-1',
        filename: 'spring.jpg',
        originalPath: '/uploads/2025/05/01/spring.jpg',
        thumbnailPath: '/thumbnails/2025/05/01/spring.jpg',
        mediaType: 'PHOTO',
        fileSize: 2048,
        width: 1000,
        height: 800,
        takenAt: new Date('2025-05-01T10:00:00Z'),
        year: 2025,
        month: 5,
        day: 1,
        isFavorite: true,
        aiTags: ['野餐', '春游'],
        sceneCategory: '户外',
        location: { city: '杭州', country: '中国' },
        uploadedBy: owner.sub,
        familyId: 'f-1',
        visibility: 'FAMILY',
      }),
      ds.manager.create(Media, {
        id: 'm-2025-2',
        filename: 'clip.mp4',
        originalPath: '/uploads/2025/05/02/clip.mp4',
        thumbnailPath: '/thumbnails/2025/05/02/clip.jpg',
        mediaType: 'VIDEO',
        fileSize: 4096,
        width: 1920,
        height: 1080,
        takenAt: new Date('2025-05-02T10:00:00Z'),
        year: 2025,
        month: 5,
        day: 2,
        aiTags: ['春游'],
        sceneCategory: '户外',
        uploadedBy: owner.sub,
        familyId: 'f-1',
        visibility: 'FAMILY',
      }),
      ds.manager.create(Media, {
        id: 'm-2025-trashed',
        filename: 'deleted.jpg',
        originalPath: '/uploads/2025/05/03/deleted.jpg',
        thumbnailPath: '/thumbnails/2025/05/03/deleted.jpg',
        mediaType: 'PHOTO',
        width: 800,
        height: 600,
        takenAt: new Date('2025-05-03T10:00:00Z'),
        year: 2025,
        month: 5,
        day: 3,
        deletedAt: new Date(),
        uploadedBy: owner.sub,
        familyId: 'f-1',
        visibility: 'FAMILY',
      }),
      ds.manager.create(Media, {
        id: 'm-2024-1',
        filename: 'old.jpg',
        originalPath: '/uploads/2024/10/01/old.jpg',
        thumbnailPath: '/thumbnails/2024/10/01/old.jpg',
        mediaType: 'PHOTO',
        width: 800,
        height: 600,
        takenAt: new Date('2024-10-01T10:00:00Z'),
        year: 2024,
        month: 10,
        day: 1,
        uploadedBy: owner.sub,
        familyId: 'f-1',
        visibility: 'FAMILY',
      }),
    ])

    await ds.manager.insert(Note, {
      id: 'n-1',
      mediaId: 'm-2025-1',
      userId: owner.sub,
      content: '西湖边的野餐，微风拂面。',
      mood: '☀️',
      tags: ['春游'],
    })

    const review = await mediaService.getYearReview(2025, owner)
    expect(review.year).toBe(2025)
    expect(review.availableYears).toEqual([2025, 2024])
    expect(review.summary.total).toBe(2)
    expect(review.summary.photos).toBe(1)
    expect(review.summary.videos).toBe(1)
    expect(review.summary.favorites).toBe(1)
    expect(review.summary.activeDays).toBe(2)
    expect(review.busiestMonth).toEqual({ month: 5, count: 2 })
    expect(review.topAiTags[0]).toEqual({ tag: '春游', count: 2 })
    expect(review.topPlaces[0]).toEqual({ place: '杭州', count: 1 })
    expect(review.stories).toHaveLength(1)
    expect(review.highlights[0].id).toBe('m-2025-1')
  })
})
