import 'reflect-metadata'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { DataSource } from 'typeorm'
import { ForbiddenException } from '@nestjs/common'
import { User } from '@users/entities/user.entity'
import { Media } from '@media/entities/media.entity'
import { Note } from '@notes/entities/note.entity'
import { MediaComment } from '@notes/entities/media-comment.entity'
import { Album } from '@albums/entities/album.entity'
import { AlbumMedia } from '@albums/entities/album-media.entity'
import { Family } from '@families/entities/family.entity'
import { FamilyMember } from '@families/entities/family-member.entity'
import { OperationLog } from '@logs/operation-log.entity'
import { MediaService } from '@media/media.service'
import { inferTakenAtFromFilename, parseLastModified } from '@common/utils/media-date'
import { lookupChinaCity, findNearestChinaCity } from '@common/utils/china-cities'

describe('V3-C1：老照片日期兜底、单张/批量补录与 3D 地图足迹聚合', () => {
  let ds: DataSource
  let mediaService: MediaService

  const user = { sub: 'u-1', role: 'MEMBER', familyId: 'f-1' }
  const other = { sub: 'u-2', role: 'MEMBER', familyId: 'f-2' }

  beforeEach(async () => {
    ds = new DataSource({
      type: 'better-sqlite3' as any,
      database: ':memory:',
      entities: [User, Media, Note, MediaComment, Album, AlbumMedia, Family, FamilyMember, OperationLog],
      synchronize: true,
    })
    await ds.initialize()
    await ds.manager.insert(User, [
      { id: user.sub, username: 'alice', email: 'a@e.com', passwordHash: 'h', role: 'MEMBER', currentFamilyId: 'f-1' },
      { id: other.sub, username: 'bob', email: 'b@e.com', passwordHash: 'h', role: 'MEMBER', currentFamilyId: 'f-2' },
    ])
    mediaService = new MediaService(ds.getRepository(Media), { enqueueTag: () => {} } as any)
  })

  afterEach(async () => {
    if (ds?.isInitialized) await ds.destroy()
  })

  it('inferTakenAtFromFilename 准确识别微信图片日期、mmexport 毫秒时间戳、手机命名与 lastModified', () => {
    const now = new Date('2026-12-10T12:00:00Z')

    const wx = inferTakenAtFromFilename('微信图片_20240815193022.jpg', now)
    expect(wx?.getFullYear()).toBe(2024)
    expect(wx?.getMonth()).toBe(7)
    expect(wx?.getDate()).toBe(15)

    const mm = inferTakenAtFromFilename('mmexport1705312456789.jpg', now)
    expect(mm?.getTime()).toBe(1705312456789)

    const phone = inferTakenAtFromFilename('IMG_20230501_142033.jpg', now)
    expect(phone?.getFullYear()).toBe(2023)
    expect(phone?.getMonth()).toBe(4)
    expect(phone?.getDate()).toBe(1)

    const dashed = inferTakenAtFromFilename('2019-07-18 15.22.10.png', now)
    expect(dashed?.getFullYear()).toBe(2019)
    expect(dashed?.getMonth()).toBe(6)
    expect(dashed?.getDate()).toBe(18)

    expect(inferTakenAtFromFilename('random_photo_99999999.jpg', now)).toBeNull()

    const lm = parseLastModified(String(Date.UTC(2021, 9, 1)), now)
    expect(lm?.getUTCFullYear()).toBe(2021)
  })

  it('findNearestChinaCity 根据 GPS 经纬度离线匹配最近的中国城市，并排除海外坐标', () => {
    // 八达岭长城（北京延庆）
    expect(findNearestChinaCity(40.3598, 116.0199)?.name).toBe('北京')
    // 西湖雷峰塔（杭州）
    expect(findNearestChinaCity(30.231, 120.148)?.name).toBe('杭州')
    // 布达拉宫（拉萨）
    expect(findNearestChinaCity(29.655, 91.118)?.name).toBe('拉萨')
    // 亚龙湾（三亚）
    expect(findNearestChinaCity(18.201, 109.635)?.name).toBe('三亚')
    // 东京（海外坐标不应误匹配国内城市）
    expect(findNearestChinaCity(35.6762, 139.6503)).toBeNull()
    // 异常 (0, 0) 坐标
    expect(findNearestChinaCity(0, 0)).toBeNull()
  })

  it('updateMetadata 与 batchUpdateMetadata 同步重算年月日并自动匹配中国城市坐标，拦截越权修改', async () => {
    await ds.manager.save(Media, [
      ds.manager.create(Media, {
        id: 'm-1',
        filename: 'old1.jpg',
        originalPath: '/uploads/2026/12/10/old1.jpg',
        thumbnailPath: '/thumbnails/2026/12/10/old1.jpg',
        mediaType: 'PHOTO',
        width: 1200,
        height: 900,
        takenAt: new Date('2026-12-10T00:00:00Z'),
        year: 2026,
        month: 12,
        day: 10,
        uploadedBy: user.sub,
        familyId: 'f-1',
        visibility: 'FAMILY',
      }),
      ds.manager.create(Media, {
        id: 'm-2',
        filename: 'trip.mp4',
        originalPath: '/uploads/2026/12/10/trip.mp4',
        thumbnailPath: '/thumbnails/2026/12/10/trip.jpg',
        mediaType: 'VIDEO',
        width: 1280,
        height: 720,
        takenAt: new Date('2026-12-10T00:00:00Z'),
        year: 2026,
        month: 12,
        day: 10,
        uploadedBy: user.sub,
        familyId: 'f-1',
        visibility: 'FAMILY',
      }),
      ds.manager.create(Media, {
        id: 'm-other',
        filename: 'other.jpg',
        originalPath: '/uploads/2026/12/10/other.jpg',
        thumbnailPath: '/thumbnails/2026/12/10/other.jpg',
        mediaType: 'PHOTO',
        width: 1200,
        height: 900,
        takenAt: new Date('2026-12-10T00:00:00Z'),
        year: 2026,
        month: 12,
        day: 10,
        uploadedBy: other.sub,
        familyId: 'f-2',
        visibility: 'FAMILY',
      }),
    ])

    const updated = await mediaService.updateMetadata(
      'm-1',
      { takenAt: '2018-07-15T08:00:00.000Z', city: '丽江市' },
      user,
    )
    expect(updated?.year).toBe(2018)
    expect(updated?.month).toBe(7)
    expect(updated?.day).toBe(15)
    expect(updated?.location?.city).toBe('丽江')
    expect(updated?.location?.country).toBe('中国')
    expect(updated?.location?.lat).toBeCloseTo(lookupChinaCity('丽江')!.lat, 2)

    await expect(
      mediaService.updateMetadata('m-other', { city: '北京' }, user),
    ).rejects.toThrow(ForbiddenException)

    const batch = await mediaService.batchUpdateMetadata(
      { mediaIds: ['m-1', 'm-2', 'm-other'], takenAt: '2024-10-02T10:00:00.000Z', city: '成都' },
      user,
    )
    expect(batch.updatedCount).toBe(2)
    expect(batch.skippedCount).toBe(1)

    const places = await mediaService.getPlaces(user)
    expect(places.totalLocations).toBe(1)
    expect(places.places[0].city).toBe('成都')
    expect(places.places[0].province).toBe('四川省')
    expect(places.places[0].isChina).toBe(true)
    expect(places.places[0].photoCount).toBe(1)
    expect(places.places[0].videoCount).toBe(1)
  })
})
