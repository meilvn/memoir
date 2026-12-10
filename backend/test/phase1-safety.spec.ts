import 'reflect-metadata'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { ConflictException, NotFoundException } from '@nestjs/common'
import { DataSource } from 'typeorm'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from 'fs'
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
import { MediaService } from '@media/media.service'
import { OrphanCleanupService } from '@common/maintenance/orphan-cleanup.service'
import { buildZipBuffer } from '@common/utils/zip-builder'

describe('Phase 1 数据安全感：回收站 + SHA-256 去重 + ZIP 导出', () => {
  let ds: DataSource
  let mediaService: MediaService
  let cleanup: OrphanCleanupService
  let tempDir: string

  const user = { sub: 'u-1', role: 'MEMBER', familyId: 'f-1' }

  beforeEach(async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'memoir-phase1-'))
    ds = new DataSource({
      type: 'better-sqlite3' as any,
      database: ':memory:',
      entities: [User, Media, Note, Album, AlbumMedia, Family, FamilyMember, OperationLog],
      synchronize: true,
    })
    await ds.initialize()
    await ds.manager.insert(User, {
      id: user.sub,
      username: 'tester',
      email: 'tester@example.com',
      passwordHash: 'hash',
      role: 'MEMBER',
    })
    mediaService = new MediaService(ds.getRepository(Media), { enqueueTag: () => {} } as any)
    cleanup = new OrphanCleanupService(ds)
  })

  afterEach(async () => {
    cleanup.onModuleDestroy()
    if (ds?.isInitialized) await ds.destroy()
    if (tempDir && existsSync(tempDir)) rmSync(tempDir, { recursive: true, force: true })
  })

  async function seedMedia(id: string, extra: Partial<Media> = {}) {
    return ds.manager.save(
      Media,
      ds.manager.create(Media, {
        id,
        filename: `${id}.jpg`,
        originalPath: `/uploads/2024/05/01/${id}.jpg`,
        thumbnailPath: `/thumbnails/2024/05/01/${id}_thumb.jpg`,
        mediaType: 'PHOTO',
        width: 800,
        height: 600,
        takenAt: new Date('2024-05-01T10:00:00Z'),
        year: 2024,
        month: 5,
        day: 1,
        uploadedBy: user.sub,
        familyId: user.familyId,
        visibility: 'FAMILY',
        ...extra,
      }),
    )
  }

  it('软删除移入回收站后常规查询不可见，恢复后重新出现，彻底删除/清空才真正移除', async () => {
    const m1 = await seedMedia('m-1')
    const m2 = await seedMedia('m-2')

    const delRes = await mediaService.remove(m1.id, user)
    expect(delRes.softDeleted).toBe(true)

    const active = await mediaService.findAll({ page: 1, limit: 20 } as any, user)
    expect(active.total).toBe(1)
    expect(active.items[0].id).toBe(m2.id)

    await expect(mediaService.findOne(m1.id, user)).rejects.toBeInstanceOf(NotFoundException)

    const trash = await mediaService.findTrash(user)
    expect(trash.total).toBe(1)
    expect(trash.items[0].id).toBe(m1.id)
    expect(trash.items[0].daysLeft).toBeGreaterThanOrEqual(29)

    await mediaService.restore(m1.id, user)
    const afterRestore = await mediaService.findAll({ page: 1, limit: 20 } as any, user)
    expect(afterRestore.total).toBe(2)

    await mediaService.remove(m1.id, user)
    await mediaService.remove(m2.id, user)
    const emptied = await mediaService.emptyTrash(user)
    expect(emptied.deleted).toBe(2)
    expect((await mediaService.findTrash(user)).total).toBe(0)
  })

  it('回收站超过 30 天由 OrphanCleanupService 自动彻底清理，30 天内的回收站文件受保护不被误删', async () => {
    const keepFile = join(tempDir, 'uploads', '2024', '05', '01', 'in-trash-keep.jpg')
    const oldFile = join(tempDir, 'uploads', '2024', '05', '01', 'in-trash-expired.jpg')
    mkdirSync(join(tempDir, 'uploads', '2024', '05', '01'), { recursive: true })
    writeFileSync(keepFile, 'recent-trash')
    writeFileSync(oldFile, 'expired-trash')

    await seedMedia('m-recent-trash', {
      originalPath: '/uploads/2024/05/01/in-trash-keep.jpg',
      deletedAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
    })
    await seedMedia('m-expired-trash', {
      originalPath: '/uploads/2024/05/01/in-trash-expired.jpg',
      deletedAt: new Date(Date.now() - 35 * 24 * 60 * 60 * 1000),
    })

    const rep = await cleanup.sweep({ dryRun: false, graceMs: 0, baseDir: tempDir })
    expect(rep.purgedTrash).toBe(1)
    expect(existsSync(keepFile)).toBe(true)
    expect(existsSync(oldFile)).toBe(false)
    expect(await ds.getRepository(Media).count()).toBe(1)
  })

  it('上传相同内容触发 SHA-256 去重（409 Conflict）并自动清理临时文件', async () => {
    const fakeImg = join(tempDir, 'dup-upload.jpg')
    writeFileSync(fakeImg, 'identical-photo-bytes-12345')

    const { createHash } = await import('crypto')
    const expectedHash = createHash('sha256').update('identical-photo-bytes-12345').digest('hex')
    await seedMedia('m-existing', { filename: 'existing.jpg', contentHash: expectedHash })

    await expect(
      mediaService.upload(
        {
          path: fakeImg,
          originalname: 'dup-upload.jpg',
          mimetype: 'image/jpeg',
          size: 27,
        } as any,
        user,
      ),
    ).rejects.toBeInstanceOf(ConflictException)

    expect(existsSync(fakeImg)).toBe(false)
  })

  it('buildZipBuffer 与 exportZip 生成合法 UTF-8 ZIP 压缩包（含照片、stories.md 与 metadata.json）', async () => {
    const zip = buildZipBuffer([
      { name: '2024/05/海边全家福.jpg', data: Buffer.from('jpeg-bytes') },
      { name: 'stories.md', data: Buffer.from('# 家庭回忆录\n五一海边', 'utf8') },
    ])
    // Local file header PK\x03\x04 + EOCD PK\x05\x06
    expect(zip.readUInt32LE(0)).toBe(0x04034b50)
    expect(zip.indexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))).toBeGreaterThan(0)
    expect(zip.toString('utf8')).toContain('2024/05/海边全家福.jpg')
    expect(zip.toString('utf8')).toContain('五一海边')

    const m = await seedMedia('m-exp')
    await ds.manager.save(
      Note,
      ds.manager.create(Note, {
        mediaId: m.id,
        userId: user.sub,
        content: '难忘的夏日旅行',
        mood: '😊',
        tags: ['旅行'],
      }),
    )

    const out = await mediaService.exportZip({ mediaIds: [m.id] }, user)
    expect(out.count).toBe(1)
    expect(out.filename.endsWith('.zip')).toBe(true)
    expect(out.buffer.readUInt32LE(0)).toBe(0x04034b50)
    expect(out.buffer.toString('utf8')).toContain('stories.md')
    expect(out.buffer.toString('utf8')).toContain('metadata.json')
    expect(out.buffer.toString('utf8')).toContain('难忘的夏日旅行')
  })
})
