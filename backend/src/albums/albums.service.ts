import { Injectable, NotFoundException, ForbiddenException, ConflictException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { Album } from './entities/album.entity'
import { Media } from '@media/entities/media.entity'
import { CreateAlbumDto } from './dto/create-album.dto'
import { UpdateAlbumDto } from './dto/update-album.dto'

@Injectable()
export class AlbumsService {
  constructor(
    @InjectRepository(Album)
    private albumsRepo: Repository<Album>,
  ) {}

  async create(dto: CreateAlbumDto, userId: string) {
    const album = this.albumsRepo.create({
      name: dto.name,
      description: dto.description,
      isPublic: dto.isPublic ?? false,
      createdBy: userId,
    })
    return this.albumsRepo.save(album)
  }

  async findAll(userId: string) {
    const qb = this.albumsRepo.createQueryBuilder('a')
    qb.where('a.created_by = :uid OR a.is_public = true', { uid: userId })
    qb.orderBy('a.updated_at', 'DESC')
    return qb.getMany()
  }

  async findOne(id: string, userId: string) {
    const album = await this.albumsRepo.findOne({ where: { id } })
    if (!album) throw new NotFoundException('相册不存在')
    if (album.createdBy !== userId && !album.isPublic) {
      throw new ForbiddenException('无权访问此相册')
    }
    return album
  }

  async update(id: string, dto: UpdateAlbumDto, userId: string) {
    const album = await this.findOne(id, userId)
    if (album.createdBy !== userId) {
      throw new ForbiddenException('无权编辑此相册')
    }
    Object.assign(album, dto)
    return this.albumsRepo.save(album)
  }

  async remove(id: string, userId: string) {
    const album = await this.findOne(id, userId)
    if (album.createdBy !== userId) {
      throw new ForbiddenException('无权删除此相册')
    }
    // 「解除媒体归属」+「删除相册」必须同一个事务：
    // 否则第一步成功后进程崩溃/第二步失败，会留下一个空相册（数据不一致）。
    await this.albumsRepo.manager.transaction(async (manager) => {
      await manager
        .createQueryBuilder()
        .update('media')
        .set({ albumId: null })
        .where('album_id = :id', { id })
        .execute()
      await manager.delete(Album, { id })
    })
  }

  async addMedia(albumId: string, mediaId: string, userId: string) {
    const album = await this.findOne(albumId, userId)
    if (album.createdBy !== userId) {
      throw new ForbiddenException('无权编辑此相册')
    }

    // media.album_id 是单值外键，一张照片只能属于一个相册。
    //
    // 注意：这里不能写成「先 findOne 校验 album_id 为空，再无条件 UPDATE」。
    // 两条语句之间存在 await 让出的窗口，两个用户同时把同一张照片加入不同相册时，
    // 会双双通过校验、后写者覆盖先写者，把对方相册的数据静默破坏。
    //
    // 正确做法：把「照片当前不属于其他相册」这个前提直接写进 UPDATE 的 WHERE 条件，
    // 由数据库的写串行化保证原子性，再用 affected 判断是否真的更新成功。
    const res = await this.albumsRepo.manager
      .createQueryBuilder()
      .update('media')
      .set({ albumId })
      .where('id = :mid AND (album_id IS NULL OR album_id = :aid)', { mid: mediaId, aid: albumId })
      .execute()

    if (!res.affected) {
      // 没更新到：要么照片不存在，要么已属于其他相册
      const exists = await this.albumsRepo.manager.findOne(Media, {
        where: { id: mediaId },
        select: { id: true },
      })
      if (!exists) throw new NotFoundException('照片不存在')
      throw new ConflictException('该照片已属于其他相册，请先从原相册移除')
    }

    return album
  }

  async removeMedia(albumId: string, mediaId: string, userId: string) {
    const album = await this.findOne(albumId, userId)
    if (album.createdBy !== userId) {
      throw new ForbiddenException('无权编辑此相册')
    }
    // WHERE 里带上 album_id = :aid：只解绑「确实属于本相册」的照片，
    // 避免并发下把已经移到别的相册的照片误清空（跨相册误操作）。
    await this.albumsRepo.manager
      .createQueryBuilder()
      .update('media')
      .set({ albumId: null })
      .where('id = :mid AND album_id = :aid', { mid: mediaId, aid: albumId })
      .execute()
    return album
  }
}
