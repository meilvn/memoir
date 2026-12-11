import 'reflect-metadata'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { ForbiddenException } from '@nestjs/common'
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
import { FamilyMilestone } from '../src/milestones/entities/family-milestone.entity'
import { Person } from '../src/people/entities/person.entity'
import { MediaFace } from '../src/people/entities/media-face.entity'
import { MilestonesService, computeMilestoneCountdown } from '../src/milestones/milestones.service'
import { PeopleService } from '../src/people/people.service'
import { MediaService } from '@media/media.service'
import { AddMilestonesAndFaces1797700000000 } from '../src/migrations/1797700000000-AddMilestonesAndFaces'

function makeDescriptor(seed: number, noise = 0): number[] {
  return Array.from({ length: 128 }, (_, i) => {
    const base = Math.sin(seed * 13.7 + i * 0.41) * 0.45
    return Number((base + Math.cos(i * 3.1) * noise).toFixed(4))
  })
}

describe('V3-C2 家庭纪念日 & 全离线人脸识别聚类人物墙', () => {
  let ds: DataSource
  let milestonesService: MilestonesService
  let peopleService: PeopleService
  let mediaService: MediaService

  const mom = { sub: 'u-mom', role: 'MEMBER', familyId: 'f-1' }
  const dad = { sub: 'u-dad', role: 'MEMBER', familyId: 'f-1' }
  const stranger = { sub: 'u-stranger', role: 'MEMBER', familyId: 'f-2' }

  beforeEach(async () => {
    ds = new DataSource({
      type: 'better-sqlite3' as any,
      database: ':memory:',
      entities: [
        User,
        Media,
        Note,
        MediaComment,
        Album,
        AlbumMedia,
        Family,
        FamilyMember,
        OperationLog,
        FamilyMilestone,
        Person,
        MediaFace,
      ],
      synchronize: true,
    })
    await ds.initialize()

    await ds.manager.insert(User, [
      { id: mom.sub, username: 'mom', nickname: '妈妈', email: 'm@e.com', passwordHash: 'h', role: 'MEMBER', currentFamilyId: 'f-1' },
      { id: dad.sub, username: 'dad', nickname: '爸爸', email: 'd@e.com', passwordHash: 'h', role: 'MEMBER', currentFamilyId: 'f-1' },
      { id: stranger.sub, username: 'other', nickname: '路人', email: 'o@e.com', passwordHash: 'h', role: 'MEMBER', currentFamilyId: 'f-2' },
    ])

    milestonesService = new MilestonesService(
      ds.getRepository(FamilyMilestone),
      ds.getRepository(Media),
    )
    peopleService = new PeopleService(
      ds.getRepository(Person),
      ds.getRepository(MediaFace),
      ds.getRepository(Media),
      ds,
    )
    mediaService = new MediaService(ds.getRepository(Media), { enqueueTag: () => {} } as any)
  })

  afterEach(async () => {
    if (ds?.isInitialized) await ds.destroy()
  })

  async function seedPhoto(id: string, takenIso: string, owner = mom, deletedAt: Date | null = null) {
    const d = new Date(takenIso)
    return ds.manager.save(
      Media,
      ds.manager.create(Media, {
        id,
        filename: `${id}.jpg`,
        originalPath: `/uploads/${id}.jpg`,
        thumbnailPath: `/thumbnails/${id}.jpg`,
        mediaType: 'PHOTO',
        width: 1200,
        height: 900,
        takenAt: d,
        year: d.getUTCFullYear(),
        month: d.getUTCMonth() + 1,
        day: d.getUTCDate(),
        uploadedBy: owner.sub,
        familyId: owner.familyId,
        visibility: 'FAMILY',
        deletedAt,
      }),
    )
  }

  it('AddMilestonesAndFaces 迁移在已有库上重复执行幂等不报错', async () => {
    const mig = new AddMilestonesAndFaces1797700000000()
    const qr = ds.createQueryRunner()
    try {
      await expect(mig.up(qr)).resolves.toBeUndefined()
      await expect(mig.up(qr)).resolves.toBeUndefined()
    } finally {
      await qr.release()
    }
  })

  it('纪念日倒计时精确处理跨年与闰年 2 月 29 日，并聚合历年同日窗口内未删除照片', async () => {
    // 闰年 2 月 29 日在平年 2025 自动落到 2 月 28 日
    const leapRes = computeMilestoneCountdown('2020-02-29', true, new Date(2025, 1, 20))
    expect(leapRes.nextOccurrenceDate).toBe('2025-02-28')
    expect(leapRes.daysUntilNext).toBe(8)
    expect(leapRes.yearsCount).toBe(5)

    // 当天纪念日
    const todayRes = computeMilestoneCountdown('2018-06-15', true, new Date(2026, 5, 15))
    expect(todayRes.daysUntilNext).toBe(0)
    expect(todayRes.isToday).toBe(true)
    expect(todayRes.yearsCount).toBe(8)

    await seedPhoto('m-bday-2023', '2023-06-15T10:00:00Z')
    await seedPhoto('m-bday-2024', '2024-06-17T10:00:00Z') // +2 天窗口内
    await seedPhoto('m-bday-del', '2025-06-15T10:00:00Z', mom, new Date()) // 回收站排除
    await seedPhoto('m-other-day', '2024-10-01T10:00:00Z')
    await seedPhoto('m-stranger', '2024-06-15T10:00:00Z', stranger) // 他人家庭排除

    const created = await milestonesService.create(
      { title: '宝宝生日', milestoneDate: '2020-06-15', kind: 'birthday', repeatYearly: true },
      mom,
    )
    const list = await milestonesService.findAll(dad)
    expect(list).toHaveLength(1)
    expect(list[0].matchedCount).toBe(2)

    const matched = await milestonesService.findMedia(created.id, dad)
    expect(matched.items.map((m) => m.id)).toEqual(['m-bday-2024', 'm-bday-2023'])

    // 他人家庭无权访问
    await expect(milestonesService.findMedia(created.id, stranger)).rejects.toBeInstanceOf(
      ForbiddenException,
    )
  })

  it('人脸扫描自动欧氏距离聚类归人、命名一次自动沿用，并支持合并、手动补标与画廊/搜索联动', async () => {
    const p1 = await seedPhoto('f-photo-1', '2025-01-10T10:00:00Z')
    const p2 = await seedPhoto('f-photo-2', '2025-02-10T10:00:00Z')
    const p3 = await seedPhoto('f-photo-3', '2025-03-10T10:00:00Z')

    // 初始 3 张待扫描
    const unscanned1 = await peopleService.getUnscannedPhotos(mom, 20)
    expect(unscanned1.remaining).toBe(3)

    const vecBabyA = makeDescriptor(1, 0)
    const vecBabyB = makeDescriptor(1, 0.015) // 极相近 → 自动归入同一人
    const vecDad = makeDescriptor(9, 0) // 明显不同 → 新聚类

    // 第 1 张：合照（宝宝 + 爸爸）
    const scan1 = await peopleService.saveScanResult(
      p1.id,
      {
        faces: [
          { box: { x: 0.1, y: 0.2, width: 0.2, height: 0.25 }, descriptor: vecBabyA, confidence: 0.96 },
          { box: { x: 0.5, y: 0.15, width: 0.22, height: 0.28 }, descriptor: vecDad, confidence: 0.94 },
        ],
      },
      mom,
    )
    expect(scan1.newClusters).toBe(2)
    expect(scan1.matchedCount).toBe(0)

    const babyId = scan1.faces[0].personId
    const dadId = scan1.faces[1].personId
    await peopleService.updatePerson(babyId, { name: '小宝' }, mom)

    // 第 2 张：单人照（宝宝）→ 自动匹配到已命名的「小宝」
    const scan2 = await peopleService.saveScanResult(
      p2.id,
      {
        faces: [
          { box: { x: 0.3, y: 0.2, width: 0.25, height: 0.3 }, descriptor: vecBabyB, confidence: 0.95 },
        ],
      },
      mom,
    )
    expect(scan2.matchedCount).toBe(1)
    expect(scan2.newClusters).toBe(0)
    expect(scan2.faces[0].personId).toBe(babyId)
    expect(scan2.faces[0].personName).toBe('小宝')

    // 第 3 张：风景/背影照（0 张脸）→ 仍标记已扫描，不再重复扫描
    await peopleService.saveScanResult(p3.id, { faces: [] }, mom)
    expect((await peopleService.getUnscannedPhotos(mom, 20)).remaining).toBe(0)

    // 给背影照手动补标「小宝」
    const assigned = await peopleService.assignPersonToMedia(p3.id, { personId: babyId }, mom)
    expect(assigned.map((x) => x.name)).toEqual(['小宝'])

    // 人物墙统计 + 画廊按 personId 筛选 + quickSearch 命中人物
    const wall = await peopleService.listPeople(dad)
    expect(wall.people[0].name).toBe('小宝')
    expect(wall.people[0].photoCount).toBe(3)

    const filtered = await mediaService.findAll({ personId: babyId } as any, dad)
    expect(filtered.total).toBe(3)

    const qs = await mediaService.quickSearch('小宝', dad)
    expect(qs.people).toEqual([{ id: babyId, name: '小宝' }])

    // 合并未命名的另一分组到目标人物
    const merged = await peopleService.mergePeople({ sourceIds: [dadId], targetId: babyId }, mom)
    expect(merged.person.id).toBe(babyId)
    expect((await peopleService.listPeople(mom)).people).toHaveLength(1)

    // 跨家庭隔离：外人不能修改或合并
    await expect(peopleService.updatePerson(babyId, { name: '篡改' }, stranger)).rejects.toBeInstanceOf(
      ForbiddenException,
    )
  })
})
