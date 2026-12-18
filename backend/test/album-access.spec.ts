import { describe, it, expect, vi } from 'vitest'
import { ForbiddenException, NotFoundException } from '@nestjs/common'
import { MediaService } from '../src/media/media.service'
import { Album } from '../src/albums/entities/album.entity'

// findAll 的 albumId 归属校验：私有相册仅本人可读，其余 403
describe('MediaService.findAll 相册归属校验', () => {
  function createService(album: Partial<Album> | null) {
    const manager = {
      findOne: vi.fn().mockResolvedValue(album),
    }
    const repo = {
      manager,
      createQueryBuilder: vi.fn(() => {
        const qb: any = {}
        qb.orderBy = vi.fn(() => qb)
        qb.addOrderBy = vi.fn(() => qb)
        qb.where = vi.fn(() => qb)
        qb.andWhere = vi.fn(() => qb)
        qb.leftJoin = vi.fn(() => qb)
        qb.innerJoin = vi.fn(() => qb)
        qb.skip = vi.fn(() => qb)
        qb.take = vi.fn(() => qb)
        qb.getManyAndCount = vi.fn().mockResolvedValue([[], 0])
        return qb
      }),
    }
    // MediaService 构造函数只注入 mediaRepository
    return new MediaService(repo as any)
  }

  const OWNER_ID = 'user-owner'
  const OTHER_ID = 'user-other'
  const OWNER = { sub: OWNER_ID, role: 'MEMBER', familyId: 'f1' }
  const OTHER = { sub: OTHER_ID, role: 'MEMBER', familyId: 'f1' }

  it('相册不存在时抛 NotFound', async () => {
    const svc = createService(null)
    await expect(
      svc.findAll({ albumId: 'nope', page: 1, limit: 10 } as any, OWNER),
    ).rejects.toBeInstanceOf(NotFoundException)
  })

  it('他人私有相册 → 403', async () => {
    const svc = createService({ id: 'a1', createdBy: OWNER_ID, isPublic: false })
    await expect(
      svc.findAll({ albumId: 'a1', page: 1, limit: 10 } as any, OTHER),
    ).rejects.toBeInstanceOf(ForbiddenException)
  })

  it('自己的私有相册 → 放行', async () => {
    const svc = createService({ id: 'a1', createdBy: OWNER_ID, isPublic: false })
    const res = await svc.findAll({ albumId: 'a1', page: 1, limit: 10 } as any, OWNER)
    expect(res.total).toBe(0)
  })

  it('他人公开相册 → 放行', async () => {
    const svc = createService({ id: 'a2', createdBy: OWNER_ID, isPublic: true })
    const res = await svc.findAll({ albumId: 'a2', page: 1, limit: 10 } as any, OTHER)
    expect(res.total).toBe(0)
  })

  it('未传用户访问私有相册 → 403（不能因为缺少身份就默认放行）', async () => {
    const svc = createService({ id: 'a1', createdBy: OWNER_ID, isPublic: false })
    await expect(
      svc.findAll({ albumId: 'a1', page: 1, limit: 10 } as any, undefined),
    ).rejects.toBeInstanceOf(ForbiddenException)
  })

  it('不带 albumId 时不做相册校验（普通画廊）', async () => {
    const svc = createService({ id: 'a1', createdBy: OWNER_ID, isPublic: false })
    const res = await svc.findAll({ page: 1, limit: 10 } as any, OTHER)
    expect(res.total).toBe(0)
  })
})
