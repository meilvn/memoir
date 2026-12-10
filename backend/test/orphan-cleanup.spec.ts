import 'reflect-metadata'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { DataSource } from 'typeorm'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync, utimesSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { User } from '@users/entities/user.entity'
import { Media } from '@media/entities/media.entity'
import { Note } from '@notes/entities/note.entity'
import { Album } from '@albums/entities/album.entity'
import { AlbumMedia } from '@albums/entities/album-media.entity'
import { Family } from '@families/entities/family.entity'
import { FamilyMember } from '@families/entities/family-member.entity'
import { OperationLog } from '@logs/operation-log.entity'
import { OrphanCleanupService } from '@common/maintenance/orphan-cleanup.service'

describe('OrphanCleanupService 孤儿文件定时清扫', () => {
  let ds: DataSource
  let tempBase: string
  let cleanup: OrphanCleanupService

  beforeEach(async () => {
    tempBase = mkdtempSync(join(tmpdir(), 'memoir-orphan-test-'))
    ds = new DataSource({
      type: 'better-sqlite3' as any,
      database: ':memory:',
      entities: [User, Media, Note, Album, AlbumMedia, Family, FamilyMember, OperationLog],
      synchronize: true,
    })
    await ds.initialize()
    cleanup = new OrphanCleanupService(ds)
  })

  afterEach(async () => {
    cleanup.onModuleDestroy()
    if (ds?.isInitialized) await ds.destroy()
    if (tempBase && existsSync(tempBase)) rmSync(tempBase, { recursive: true, force: true })
  })

  function writeDiskFile(relPath: string, content: string, ageMs: number) {
    const abs = join(tempBase, ...relPath.split('/'))
    mkdirSync(join(abs, '..'), { recursive: true })
    writeFileSync(abs, content)
    const ts = new Date(Date.now() - ageMs)
    utimesSync(abs, ts, ts)
    return abs
  }

  it('dryRun 仅统计不删文件；live 模式只清超过宽限期的孤儿文件并回收空目录，保护已引用与新上传文件', async () => {
    const TWO_HOURS = 2 * 60 * 60 * 1000
    const GRACE = 30 * 60 * 1000

    // 1) 库里正常引用的文件（原图 + 多档缩略图 + 头像 + 相册封面）
    await ds.manager.insert(User, {
      id: 'u-1',
      username: 'tester',
      email: 'tester@example.com',
      passwordHash: 'hash',
      role: 'MEMBER',
      avatarUrl: '/uploads/avatars/keep-avatar.jpg',
    })
    await ds.manager.save(
      Media,
      ds.manager.create(Media, {
        id: 'm-keep',
        filename: 'keep.jpg',
        originalPath: '/uploads/2024/05/01/keep.jpg',
        thumbnailPath: '/thumbnails/2024/05/01/keep_s400.jpg',
        thumbnails: {
          s200: '/thumbnails/2024/05/01/keep_s200.jpg',
          s400: '/thumbnails/2024/05/01/keep_s400.jpg',
        },
        mediaType: 'PHOTO',
        width: 800,
        height: 600,
        takenAt: new Date('2024-05-01T10:00:00Z'),
        year: 2024,
        month: 5,
        day: 1,
        uploadedBy: 'u-1',
      }),
    )

    const keepOrig = writeDiskFile('uploads/2024/05/01/keep.jpg', 'orig-data', TWO_HOURS)
    const keepThumb200 = writeDiskFile('thumbnails/2024/05/01/keep_s200.jpg', 'thumb200', TWO_HOURS)
    const keepThumb400 = writeDiskFile('thumbnails/2024/05/01/keep_s400.jpg', 'thumb400', TWO_HOURS)
    const keepAvatar = writeDiskFile('uploads/avatars/keep-avatar.jpg', 'avatar', TWO_HOURS)

    // 2) 超过宽限期的孤儿文件（原图 + 缩略图 + 废弃头像）
    const orphanOrig = writeDiskFile('uploads/2023/01/01/orphan.jpg', 'old-orphan-orig', TWO_HOURS)
    const orphanThumb = writeDiskFile('thumbnails/2023/01/01/orphan.jpg', 'old-orphan-thumb', TWO_HOURS)
    const orphanAvatar = writeDiskFile('uploads/avatars/old-avatar.jpg', 'old-avatar', TWO_HOURS)

    // 3) 刚刚写入（宽限期内）的未入库文件：模拟正在上传中的临时文件，绝对不能误删
    const freshFile = writeDiskFile('uploads/2024/05/01/uploading-now.tmp', 'in-flight', 1000)

    // 先跑 dryRun 预检
    const dry = await cleanup.sweep({ dryRun: true, graceMs: GRACE, baseDir: tempBase })
    expect(dry.scanned).toBe(8)
    expect(dry.kept).toBe(4)
    expect(dry.skippedRecent).toBe(1)
    expect(dry.orphans).toHaveLength(3)
    expect(dry.deleted).toBe(0)
    expect(existsSync(orphanOrig)).toBe(true)

    // 再跑正式清扫
    const live = await cleanup.sweep({ dryRun: false, graceMs: GRACE, baseDir: tempBase })
    expect(live.scanned).toBe(8)
    expect(live.kept).toBe(4)
    expect(live.skippedRecent).toBe(1)
    expect(live.deleted).toBe(3)
    expect(live.errors).toHaveLength(0)

    // 合法引用文件 + 宽限期内文件完整保留
    expect(existsSync(keepOrig)).toBe(true)
    expect(existsSync(keepThumb200)).toBe(true)
    expect(existsSync(keepThumb400)).toBe(true)
    expect(existsSync(keepAvatar)).toBe(true)
    expect(existsSync(freshFile)).toBe(true)

    // 孤儿文件已清理，且空子目录已回收，但根目录保留
    expect(existsSync(orphanOrig)).toBe(false)
    expect(existsSync(orphanThumb)).toBe(false)
    expect(existsSync(orphanAvatar)).toBe(false)
    expect(existsSync(join(tempBase, 'uploads', '2023'))).toBe(false)
    expect(existsSync(join(tempBase, 'uploads', 'avatars'))).toBe(true)
    expect(existsSync(join(tempBase, 'uploads'))).toBe(true)
    expect(existsSync(join(tempBase, 'thumbnails'))).toBe(true)
  })
})
