import 'reflect-metadata'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { BadRequestException } from '@nestjs/common'
import { DataSource } from 'typeorm'
import { User } from '@users/entities/user.entity'
import { Media } from '@media/entities/media.entity'
import { Note } from '@notes/entities/note.entity'
import { Album } from '@albums/entities/album.entity'
import { AlbumMedia } from '@albums/entities/album-media.entity'
import { Family } from '@families/entities/family.entity'
import { FamilyMember } from '@families/entities/family-member.entity'
import { OperationLog } from '@logs/operation-log.entity'
import { MediaService } from '@media/media.service'
import { encodeMediaCursor } from '@media/media.cursor'

describe('MediaService.findAll 游标 keyset 分页', () => {
  let ds: DataSource
  let svc: MediaService

  beforeEach(async () => {
    ds = new DataSource({
      type: 'better-sqlite3' as any,
      database: ':memory:',
      entities: [User, Media, Note, Album, AlbumMedia, Family, FamilyMember, OperationLog],
      synchronize: true,
    })
    await ds.initialize()
    svc = new MediaService(ds.getRepository(Media), { enqueueTag: () => {} } as any)
  })

  afterEach(async () => {
    if (ds?.isInitialized) await ds.destroy()
  })

  async function seed(
    id: string,
    opts: { takenAt: string; filename?: string; favorite?: boolean; mediaType?: 'PHOTO' | 'VIDEO' },
  ) {
    const d = new Date(opts.takenAt)
    await ds.manager.save(
      Media,
      ds.manager.create(Media, {
        id,
        filename: opts.filename || `${id}.jpg`,
        originalPath: `/uploads/${id}.jpg`,
        thumbnailPath: `/thumbnails/${id}_thumb.jpg`,
        mediaType: opts.mediaType || 'PHOTO',
        width: 800,
        height: 600,
        takenAt: d,
        year: d.getFullYear(),
        month: d.getMonth() + 1,
        day: d.getDate(),
        isFavorite: opts.favorite || false,
        visibility: 'PUBLIC',
      }),
    )
  }

  it('newest 游标分页：相同 taken_at 靠 id 稳定，中途插入头部不重复不丢失', async () => {
    await seed('m-01', { takenAt: '2024-05-01T10:00:00Z' })
    await seed('m-02', { takenAt: '2024-05-01T10:00:00Z' })
    await seed('m-03', { takenAt: '2024-05-01T10:00:00Z' })
    await seed('m-04', { takenAt: '2024-05-02T10:00:00Z' })
    await seed('m-05', { takenAt: '2024-05-03T10:00:00Z' })

    const p1 = await svc.findAll({ limit: 2 } as any)
    expect(p1.items.map((m) => m.id)).toEqual(['m-05', 'm-04'])
    expect(p1.total).toBe(5)
    expect(p1.page).toBe(1)
    expect(p1.limit).toBe(2)
    expect(p1.totalPages).toBe(3)
    expect(p1.hasMore).toBe(true)
    expect(typeof p1.nextCursor).toBe('string')

    // 并发/增量插入更新的头部记录，不应影响后续游标页的正确性
    await seed('m-06', { takenAt: '2024-06-01T10:00:00Z' })

    const seen = [...p1.items.map((m) => m.id)]
    let cursor = p1.nextCursor
    let last: any = null
    while (cursor) {
      last = await svc.findAll({ limit: 2, cursor } as any)
      expect(last.total).toBe(6)
      expect(last.page).toBe(1)
      seen.push(...last.items.map((m: Media) => m.id))
      cursor = last.nextCursor
    }
    // 头部新增的 m-06 未被重复/错位夹带，原有 5 条全部按序出现且不重复
    expect(seen).toEqual(['m-05', 'm-04', 'm-03', 'm-02', 'm-01'])
    expect(new Set(seen).size).toBe(seen.length)
    expect(last.hasMore).toBe(false)
    expect(last.nextCursor).toBeNull()
    expect(last.items.map((m: Media) => m.id)).toEqual(['m-01'])
  })

  it('历史不带毫秒的 taken_at 与带毫秒格式混存时仍不重复不遗漏', async () => {
    await seed('m-03', { takenAt: '2024-12-25T12:00:00Z' })
    await seed('m-02', { takenAt: '2024-12-24T12:00:00Z' })
    await seed('m-01', { takenAt: '2024-12-23T12:00:00Z' })
    // 模拟历史迁移数据：SQLite 中存储为不带毫秒的 `YYYY-MM-DD HH:MM:SS`
    await ds.query("UPDATE media SET taken_at = '2024-12-25 12:00:00' WHERE id = 'm-03'")

    const ids: string[] = []
    let cursor: string | null = null
    for (let i = 0; i < 10; i++) {
      const res: any = await svc.findAll({ limit: 1, sortBy: 'newest', cursor: cursor || undefined } as any)
      ids.push(...res.items.map((m: Media) => m.id))
      if (!res.hasMore) break
      cursor = res.nextCursor
    }
    expect(ids).toEqual(['m-03', 'm-02', 'm-01'])
    expect(new Set(ids).size).toBe(3)
  })

  it('oldest 游标分页按 taken_at ASC, id ASC 稳定遍历', async () => {
    await seed('m-02', { takenAt: '2024-05-01T10:00:00Z' })
    await seed('m-01', { takenAt: '2024-05-01T10:00:00Z' })
    await seed('m-03', { takenAt: '2024-05-02T10:00:00Z' })
    await seed('m-04', { takenAt: '2024-05-03T10:00:00Z' })

    const ids: string[] = []
    let cursor: string | null = null
    for (let i = 0; i < 10; i++) {
      const res: any = await svc.findAll({ limit: 1, sortBy: 'oldest', cursor: cursor || undefined } as any)
      ids.push(...res.items.map((m: Media) => m.id))
      if (!res.hasMore) break
      cursor = res.nextCursor
    }
    expect(ids).toEqual(['m-01', 'm-02', 'm-03', 'm-04'])
  })

  it('name 游标分页按 filename ASC, id ASC 稳定遍历', async () => {
    await seed('m-02', { takenAt: '2024-05-01T10:00:00Z', filename: 'same.jpg' })
    await seed('m-01', { takenAt: '2024-05-01T10:00:00Z', filename: 'same.jpg' })
    await seed('m-03', { takenAt: '2024-05-01T10:00:00Z', filename: 'alpha.jpg' })
    await seed('m-04', { takenAt: '2024-05-01T10:00:00Z', filename: 'zeta.jpg' })

    const ids: string[] = []
    let cursor: string | null = null
    for (let i = 0; i < 10; i++) {
      const res: any = await svc.findAll({ limit: 1, sortBy: 'name', cursor: cursor || undefined } as any)
      ids.push(...res.items.map((m: Media) => m.id))
      if (!res.hasMore) break
      cursor = res.nextCursor
    }
    expect(ids).toEqual(['m-03', 'm-01', 'm-02', 'm-04'])
  })

  it('非法游标抛出 BadRequestException 400', async () => {
    await seed('m-01', { takenAt: '2024-05-01T10:00:00Z' })
    const bad = [
      'not-valid-base64!!',
      Buffer.from('not-json', 'utf8').toString('base64url'),
      Buffer.from(JSON.stringify({ v: 1, s: 'newest', id: '' }), 'utf8').toString('base64url'),
      Buffer.from(JSON.stringify({ v: 1, s: 'name', k: 123, id: 'm-01' }), 'utf8').toString('base64url'),
      Buffer.from(JSON.stringify({ v: 1, s: 'newest', k: 'bad-date', id: 'm-01' }), 'utf8').toString('base64url'),
    ]
    for (const cursor of bad) {
      await expect(svc.findAll({ cursor } as any)).rejects.toBeInstanceOf(BadRequestException)
    }
    // 排序方式与游标不一致同样拒绝
    const nameCursor = encodeMediaCursor('name', { id: 'm-01', filename: 'a.jpg' })
    await expect(
      svc.findAll({ cursor: nameCursor, sortBy: 'newest' } as any),
    ).rejects.toBeInstanceOf(BadRequestException)
  })

  it('保留旧 page 分页兼容并补充 nextCursor/hasMore，total 为过滤后总数', async () => {
    await seed('m-01', { takenAt: '2024-05-01T10:00:00Z', favorite: true })
    await seed('m-02', { takenAt: '2024-05-02T10:00:00Z', favorite: false })
    await seed('m-03', { takenAt: '2024-05-03T10:00:00Z', favorite: true })

    const page1 = await svc.findAll({ page: 1, limit: 1 } as any)
    expect(page1.items.map((m) => m.id)).toEqual(['m-03'])
    expect(page1.total).toBe(3)
    expect(page1.totalPages).toBe(3)
    expect(page1.hasMore).toBe(true)
    expect(typeof page1.nextCursor).toBe('string')

    const page3 = await svc.findAll({ page: 3, limit: 1 } as any)
    expect(page3.items.map((m) => m.id)).toEqual(['m-01'])
    expect(page3.hasMore).toBe(false)
    expect(page3.nextCursor).toBeNull()

    const fav = await svc.findAll({ favorite: true, limit: 1 } as any)
    expect(fav.total).toBe(2)
    expect(fav.items.map((m) => m.id)).toEqual(['m-03'])
    expect(fav.hasMore).toBe(true)

    const favCursor = await svc.findAll({
      favorite: true,
      limit: 1,
      cursor: fav.nextCursor,
    } as any)
    expect(favCursor.total).toBe(2)
    expect(favCursor.items.map((m) => m.id)).toEqual(['m-01'])
    expect(favCursor.hasMore).toBe(false)
    expect(favCursor.nextCursor).toBeNull()
  })
})
