import 'reflect-metadata'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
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
import { MediaService } from '@media/media.service'

describe('Phase 3 聪明找回忆：全局快速检索 + 家庭足迹聚合', () => {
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

  it('quickSearch 跨照片、相册、故事和地点聚合匹配，并严格隔离其他家庭与回收站数据', async () => {
    await ds.manager.save(Media, [
      ds.manager.create(Media, {
        id: 'm-hz-1',
        filename: 'westlake.jpg',
        originalPath: '/uploads/2025/05/01/westlake.jpg',
        thumbnailPath: '/thumbnails/2025/05/01/westlake.jpg',
        mediaType: 'PHOTO',
        width: 1000,
        height: 800,
        takenAt: new Date('2025-05-01T10:00:00Z'),
        year: 2025,
        month: 5,
        day: 1,
        sceneSummary: '杭州西湖春游泛舟',
        aiTags: ['西湖', '游船'],
        location: { city: '杭州', country: '中国', lat: 30.25, lon: 120.15 },
        uploadedBy: user.sub,
        familyId: 'f-1',
        visibility: 'FAMILY',
      }),
      ds.manager.create(Media, {
        id: 'm-hz-trashed',
        filename: 'westlake-del.jpg',
        originalPath: '/uploads/2025/05/02/del.jpg',
        thumbnailPath: '/thumbnails/2025/05/02/del.jpg',
        mediaType: 'PHOTO',
        width: 800,
        height: 600,
        takenAt: new Date('2025-05-02T10:00:00Z'),
        year: 2025,
        month: 5,
        day: 2,
        sceneSummary: '杭州被删除的照片',
        location: { city: '杭州', country: '中国' },
        deletedAt: new Date(),
        uploadedBy: user.sub,
        familyId: 'f-1',
        visibility: 'FAMILY',
      }),
      ds.manager.create(Media, {
        id: 'm-other-family',
        filename: 'other-hz.jpg',
        originalPath: '/uploads/2025/05/03/other.jpg',
        thumbnailPath: '/thumbnails/2025/05/03/other.jpg',
        mediaType: 'PHOTO',
        width: 800,
        height: 600,
        takenAt: new Date('2025-05-03T10:00:00Z'),
        year: 2025,
        month: 5,
        day: 3,
        sceneSummary: '别人家的杭州之旅',
        location: { city: '杭州', country: '中国' },
        uploadedBy: other.sub,
        familyId: 'f-2',
        visibility: 'FAMILY',
      }),
    ])

    await ds.manager.save(Album, [
      ds.manager.create(Album, {
        id: 'a-1',
        name: '杭州春日行',
        description: '西湖漫步',
        createdBy: user.sub,
        familyId: 'f-1',
        isPublic: false,
      }),
      ds.manager.create(Album, {
        id: 'a-secret',
        name: '别人家的杭州相册',
        createdBy: other.sub,
        familyId: 'f-2',
        isPublic: false,
      }),
    ])

    await ds.manager.insert(Note, [
      { id: 'n-1', mediaId: 'm-hz-1', userId: user.sub, content: '杭州的龙井茶太香了', tags: ['旅行'] },
      { id: 'n-2', mediaId: 'm-other-family', userId: other.sub, content: '杭州秘密记录', tags: [] },
    ])

    const res = await mediaService.quickSearch('杭州', user)
    expect(res.media.map((m) => m.id)).toEqual(['m-hz-1'])
    expect(res.albums.map((a) => a.id)).toEqual(['a-1'])
    expect(res.stories.map((s) => s.id)).toEqual(['n-1'])
    expect(res.places).toEqual([{ city: '杭州', country: '中国', label: '杭州', count: 1 }])

    const empty = await mediaService.quickSearch('   ', user)
    expect(empty.media).toEqual([])
  })

  it('getPlaces 按城市聚合足迹，保留坐标与最新封面并按照片数量降序排列', async () => {
    await ds.manager.save(Media, [
      ds.manager.create(Media, {
        id: 'p-1',
        filename: 'cd1.jpg',
        originalPath: '/u/cd1.jpg',
        thumbnailPath: '/t/cd1.jpg',
        mediaType: 'PHOTO',
        width: 800,
        height: 600,
        takenAt: new Date('2024-06-01T10:00:00Z'),
        year: 2024,
        month: 6,
        day: 1,
        location: { city: '成都', country: '中国', lat: 30.67, lon: 104.06 },
        uploadedBy: user.sub,
        familyId: 'f-1',
        visibility: 'FAMILY',
      }),
      ds.manager.create(Media, {
        id: 'p-2',
        filename: 'cd2.jpg',
        originalPath: '/u/cd2.jpg',
        thumbnailPath: '/t/cd2.jpg',
        mediaType: 'PHOTO',
        width: 800,
        height: 600,
        takenAt: new Date('2025-02-01T10:00:00Z'),
        year: 2025,
        month: 2,
        day: 1,
        location: { city: '成都', country: '中国', lat: 30.67, lon: 104.06 },
        uploadedBy: user.sub,
        familyId: 'f-1',
        visibility: 'FAMILY',
      }),
      ds.manager.create(Media, {
        id: 'p-3',
        filename: 'kyoto.jpg',
        originalPath: '/u/kyoto.jpg',
        thumbnailPath: '/t/kyoto.jpg',
        mediaType: 'PHOTO',
        width: 800,
        height: 600,
        takenAt: new Date('2025-01-01T10:00:00Z'),
        year: 2025,
        month: 1,
        day: 1,
        location: { city: '京都', country: '日本', lat: 35.01, lon: 135.76 },
        uploadedBy: user.sub,
        familyId: 'f-1',
        visibility: 'FAMILY',
      }),
    ])

    const res = await mediaService.getPlaces(user)
    expect(res.totalLocations).toBe(2)
    expect(res.totalTaggedMedia).toBe(3)
    expect(res.places[0].city).toBe('成都')
    expect(res.places[0].count).toBe(2)
    expect(res.places[0].coverPath).toBe('/t/cd2.jpg')
    expect(res.places[1].city).toBe('京都')
    expect(res.places[1].lat).toBeCloseTo(35.01)
  })
})
