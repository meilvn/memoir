import { Entity, PrimaryColumn, CreateDateColumn, ManyToOne, JoinColumn, Index } from 'typeorm'
import { Album } from './album.entity'
import { Media } from '../../media/entities/media.entity'

/**
 * 相册与媒体的多对多关联表：同一张照片可同时归属多个相册。
 * 联合主键 (album_id, media_id) 天然保证同一相册不会重复收录同一照片；
 * 外键均设 ON DELETE CASCADE，删相册或删照片时自动清理关联行。
 */
@Entity('album_media')
@Index('IDX_album_media_album_id', ['albumId'])
@Index('IDX_album_media_media_id', ['mediaId'])
export class AlbumMedia {
  @PrimaryColumn({ name: 'album_id', type: 'uuid' })
  albumId: string

  @PrimaryColumn({ name: 'media_id', type: 'uuid' })
  mediaId: string

  @CreateDateColumn({ name: 'added_at' })
  addedAt: Date

  @ManyToOne(() => Album, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'album_id' })
  album: Album

  @ManyToOne(() => Media, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'media_id' })
  media: Media
}
