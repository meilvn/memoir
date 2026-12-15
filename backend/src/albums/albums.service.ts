import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { Album } from './entities/album.entity'
import { AlbumMedia } from './entities/album-media.entity'
import { Media } from '@media/entities/media.entity'
import { CreateAlbumDto } from './dto/create-album.dto'
import { UpdateAlbumDto } from './dto/update-album.dto'
import { ScopeUser, applyVisibility } from '@common/family-scope'

@Injectable()
export class AlbumsService {
  constructor(
    @InjectRepository(Album)
    private albumsRepo: Repository<Album>,
    @InjectRepository(AlbumMedia)
    private albumMediaRepo: Repository<AlbumMedia>,
  ) {}

  private canEditAlbum(album: Album, user: ScopeUser) {
    return user.role === 'ADMIN' || album.createdBy === user.sub
  }

  async create(dto: CreateAlbumDto, user: ScopeUser) {
    const album = this.albumsRepo.create({
      name: dto.name,
      description: dto.description,
      isPublic: dto.isPublic ?? false,
      createdBy: user.sub,
      familyId: user.familyId || undefined,
    })
    const saved = await this.albumsRepo.save(album)
    return { ...saved, _count: 0 }
  }

  async findAll(user: ScopeUser) {
    const qb = this.albumsRepo.createQueryBuilder('a').orderBy('a.updated_at', 'DESC')
    if (user.role !== 'ADMIN') {
      // 公开 or 自己的 or 同组的
      const parts = ['a.is_public = 1', 'a.created_by = :uid']
      const params: any = { uid: user.sub }
      if (user.familyId) {
        parts.push('a.family_id = :fid')
        params.fid = user.familyId
      }
      qb.where(`(${parts.join(' OR ')})`, params)
    }
    const albums = await qb.getMany()
    return this.decorate(albums, user)
  }

  // 列表与详情共用同一套"计数 + 自动封面"逻辑，避免列表有封面、详情却是 null
  private async decorate(albums: Album[], user: ScopeUser) {
    if (!albums.length) return []

    // 从 album_media 统计每个相册的可见照片数与自动封面（未手工设置 coverPath 时取最新一张缩略图）
    const ids = albums.map((a) => a.id)
    const countQb = this.albumMediaRepo
      .createQueryBuilder('am')
      .innerJoin(Media, 'm', 'm.id = am.media_id AND m.deleted_at IS NULL')
      .select('am.album_id', 'albumId')
      .addSelect('COUNT(DISTINCT am.media_id)', 'cnt')
      .addSelect("SUM(CASE WHEN m.media_type = 'VIDEO' THEN 1 ELSE 0 END)", 'vid')
      .where('am.album_id IN (:...ids)', { ids })
      .groupBy('am.album_id')
    applyVisibility(countQb, 'm', user)
    const countRows: Array<{ albumId: string; cnt: string | number; vid: string | number }> =
      await countQb.getRawMany()
    const countMap = new Map(countRows.map((r) => [r.albumId, Number(r.cnt) || 0]))
    const videoMap = new Map(countRows.map((r) => [r.albumId, Number(r.vid) || 0]))

    const needCoverIds = albums.filter((a) => !a.coverPath).map((a) => a.id)
    const coverMap = new Map<string, string>()
    if (needCoverIds.length) {
      const coverQb = this.albumMediaRepo
        .createQueryBuilder('am')
        .innerJoin(Media, 'm', 'm.id = am.media_id AND m.deleted_at IS NULL')
        .select('am.album_id', 'albumId')
        .addSelect('m.thumbnail_path', 'thumbnailPath')
        .where('am.album_id IN (:...needCoverIds)', { needCoverIds })
        .andWhere('m.thumbnail_path IS NOT NULL')
        .orderBy('am.added_at', 'DESC')
        .addOrderBy('m.taken_at', 'DESC')
      applyVisibility(coverQb, 'm', user)
      const coverRows: Array<{ albumId: string; thumbnailPath: string }> = await coverQb.getRawMany()
      for (const row of coverRows) {
        if (!coverMap.has(row.albumId) && row.thumbnailPath) {
          coverMap.set(row.albumId, row.thumbnailPath)
        }
      }
    }

    return albums.map((a) => {
      const total = countMap.get(a.id) || 0
      const videos = videoMap.get(a.id) || 0
      return {
        ...a,
        coverPath: a.coverPath || coverMap.get(a.id) || null,
        _count: total,
        _countPhoto: total - videos,
        _countVideo: videos,
      }
    })
  }

  // 详情也带上计数与自动封面：前端详情页和列表页展示口径保持一致
  async findOneWithMeta(id: string, user: ScopeUser) {
    const album = await this.findOne(id, user)
    const [decorated] = await this.decorate([album], user)
    return decorated
  }

  async findOne(id: string, user: ScopeUser) {
    const album = await this.albumsRepo.findOne({ where: { id } })
    if (!album) throw new NotFoundException('相册不存在')
    if (user.role === 'ADMIN') return album
    const accessible =
      album.isPublic ||
      album.createdBy === user.sub ||
      (!!user.familyId && album.familyId === user.familyId)
    if (!accessible) throw new ForbiddenException('无权访问此相册')
    return album
  }

  async update(id: string, dto: UpdateAlbumDto, user: ScopeUser) {
    const album = await this.findOne(id, user)
    if (!this.canEditAlbum(album, user)) {
      throw new ForbiddenException('无权编辑此相册')
    }
    Object.assign(album, dto)
    return this.albumsRepo.save(album)
  }

  async remove(id: string, user: ScopeUser) {
    const album = await this.findOne(id, user)
    if (!this.canEditAlbum(album, user)) {
      throw new ForbiddenException('无权删除此相册')
    }
    // 同事务清理关联表、旧 album_id 字段并删除相册（绝不删除照片本身）
    await this.albumsRepo.manager.transaction(async (manager) => {
      await manager.delete(AlbumMedia, { albumId: id })
      await manager
        .createQueryBuilder()
        .update('media')
        .set({ albumId: null })
        .where('album_id = :id', { id })
        .execute()
      await manager.delete(Album, { id })
    })
  }

  async addMedia(albumId: string, mediaId: string, user: ScopeUser) {
    const album = await this.findOne(albumId, user)
    if (!this.canEditAlbum(album, user)) {
      throw new ForbiddenException('无权编辑此相册')
    }

    // 校验照片存在、未删除且对当前用户可见
    const mediaQb = this.albumsRepo.manager
      .createQueryBuilder(Media, 'm')
      .select(['m.id', 'm.thumbnailPath'])
      .where('m.id = :mid', { mid: mediaId })
      .andWhere('m.deleted_at IS NULL')
    applyVisibility(mediaQb, 'm', user)
    const media = await mediaQb.getOne()
    if (!media) throw new NotFoundException('照片不存在')

    // 多对多关联：同一照片可同时归属多个相册；联合主键 + orIgnore 保证并发下完全幂等
    await this.albumMediaRepo
      .createQueryBuilder()
      .insert()
      .into(AlbumMedia)
      .values({ albumId, mediaId })
      .orIgnore()
      .execute()

    return album
  }

  async removeMedia(albumId: string, mediaId: string, user: ScopeUser) {
    const album = await this.findOne(albumId, user)
    if (!this.canEditAlbum(album, user)) {
      throw new ForbiddenException('无权编辑此相册')
    }

    // 仅移除当前相册的关联行，不影响该照片在其他相册中的归属
    await this.albumMediaRepo.delete({ albumId, mediaId })
    await this.albumsRepo.manager
      .createQueryBuilder()
      .update('media')
      .set({ albumId: null })
      .where('id = :mid AND album_id = :aid', { mid: mediaId, aid: albumId })
      .execute()
    return album
  }
}
