import 'reflect-metadata'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { DataSource } from 'typeorm'
import { User } from '@users/entities/user.entity'
import { Media } from '@media/entities/media.entity'
import { Note } from '@notes/entities/note.entity'
import { Album } from '@albums/entities/album.entity'
import { AlbumMedia } from '@albums/entities/album-media.entity'
import { Family } from '@families/entities/family.entity'
import { FamilyMember } from '@families/entities/family-member.entity'
import { OperationLog } from '@logs/operation-log.entity'
import { AlbumsService } from '@albums/albums.service'
import { MediaService } from '@media/media.service'
import { AddAlbumMediaJoinTable1797400000000 } from '../src/migrations/1797400000000-AddAlbumMediaJoinTable'

describe('相册与照片多对多（album_media 关联表）', () => {
  let ds: DataSource
  let albumsService: AlbumsService
  let mediaService: MediaService

  const user = { sub: 'u-1', role: 'MEMBER', familyId: 'f-1' }

  beforeEach(async () => {
    ds = new DataSource({
      type: 'better-sqlite3' as any,
      database: ':memory:',
      entities: [User, Media, Note, Album, AlbumMedia, Family, FamilyMember, OperationLog],
      synchronize: true,
      prepareDatabase: (db: any) => {
        db.pragma('foreign_keys = ON')
      },
    })
    await ds.initialize()

    await ds.manager.insert(User, {
      id: user.sub,
      username: 'tester',
      email: 'tester@example.com',
      passwordHash: 'hash',
      role: 'MEMBER',
    })

    albumsService = new AlbumsService(
      ds.getRepository(Album),
      ds.getRepository(AlbumMedia),
    )
    mediaService = new MediaService(ds.getRepository(Media), {} as any)
  })

  afterEach(async () => {
    if (ds?.isInitialized) await ds.destroy()
  })

  async function seedMedia(id: string, filename = `${id}.jpg`, legacyAlbumId?: string) {
    return ds.manager.save(
      Media,
      ds.manager.create(Media, {
        id,
        filename,
        originalPath: `/uploads/2024/05/01/${filename}`,
        thumbnailPath: `/thumbnails/2024/05/01/${filename}`,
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
        albumId: legacyAlbumId,
      }),
    )
  }

  it('同一张照片可同时加入多个相册，移除一个相册不影响另一个，且重复添加幂等', async () => {
    const albumA = await albumsService.create({ name: '2024 春节' }, user)
    const albumB = await albumsService.create({ name: '爸爸妈妈' }, user)
    const photo = await seedMedia('m-1', 'family.jpg')

    await albumsService.addMedia(albumA.id, photo.id, user)
    await albumsService.addMedia(albumB.id, photo.id, user)
    // 重复添加到同一相册应幂等成功
    await albumsService.addMedia(albumA.id, photo.id, user)

    const listA = await mediaService.findAll({ albumId: albumA.id, page: 1, limit: 20 } as any, user)
    const listB = await mediaService.findAll({ albumId: albumB.id, page: 1, limit: 20 } as any, user)
    expect(listA.total).toBe(1)
    expect(listA.items[0].id).toBe(photo.id)
    expect(listB.total).toBe(1)
    expect(listB.items[0].id).toBe(photo.id)

    // findAll 统计 _count 与自动封面
    const allAlbums = await albumsService.findAll(user)
    const foundA = allAlbums.find((a) => a.id === albumA.id)
    const foundB = allAlbums.find((a) => a.id === albumB.id)
    expect(foundA?._count).toBe(1)
    expect(foundA?.coverPath).toBe(photo.thumbnailPath)
    expect(foundB?._count).toBe(1)

    // 从相册 A 移除照片：相册 A 清空，相册 B 依然保留该照片
    await albumsService.removeMedia(albumA.id, photo.id, user)
    const afterRemoveA = await mediaService.findAll({ albumId: albumA.id, page: 1, limit: 20 } as any, user)
    const afterRemoveB = await mediaService.findAll({ albumId: albumB.id, page: 1, limit: 20 } as any, user)
    expect(afterRemoveA.total).toBe(0)
    expect(afterRemoveB.total).toBe(1)

    // 删除相册 B：仅删除关联与相册，照片本体仍在 media 表中
    await albumsService.remove(albumB.id, user)
    const mediaStillExists = await ds.getRepository(Media).findOne({ where: { id: photo.id } })
    expect(mediaStillExists).not.toBeNull()
    const remainingLinks = await ds.getRepository(AlbumMedia).count()
    expect(remainingLinks).toBe(0)
  })

  it('删除照片时通过外键 CASCADE 自动清理 album_media 关联行', async () => {
    const album = await albumsService.create({ name: '旅行' }, user)
    const photo = await seedMedia('m-del', 'del.jpg')
    await albumsService.addMedia(album.id, photo.id, user)
    expect(await ds.getRepository(AlbumMedia).count()).toBe(1)

    await ds.getRepository(Media).delete({ id: photo.id })
    expect(await ds.getRepository(AlbumMedia).count()).toBe(0)
  })

  it('迁移脚本能把历史 media.album_id 无缝回填进 album_media，且可安全重复执行', async () => {
    const album = await albumsService.create({ name: '历史相册' }, user)
    const photo = await seedMedia('m-legacy', 'legacy.jpg', album.id)

    // 模拟历史环境：先清掉 album_media 表，再跑迁移 up()
    const qr = ds.createQueryRunner()
    await qr.query('DROP TABLE IF EXISTS "album_media"')

    const mig = new AddAlbumMediaJoinTable1797400000000()
    await mig.up(qr)
    // 幂等重跑一次
    await mig.up(qr)

    const links = await ds.getRepository(AlbumMedia).find()
    expect(links).toHaveLength(1)
    expect(links[0].albumId).toBe(album.id)
    expect(links[0].mediaId).toBe(photo.id)
    await qr.release()
  })
})
