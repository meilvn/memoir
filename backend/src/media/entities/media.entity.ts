import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn, Index } from 'typeorm'
import { User } from '../../users/entities/user.entity'
import { Album } from '@albums/entities/album.entity'

// 时间线/年月视图、相册详情、收藏筛选都建立对应索引，避免全表扫描
@Entity('media')
@Index('IDX_media_taken_at', ['takenAt'])
@Index('IDX_media_year_month_day', ['year', 'month', 'day'])
@Index('IDX_media_album_id', ['albumId'])
@Index('IDX_media_is_favorite', ['isFavorite'])
export class Media {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({ name: 'filename', length: 255 })
  filename: string

  @Column({ name: 'original_path', length: 500 })
  originalPath: string

  @Column({ name: 'thumbnail_path', length: 500 })
  thumbnailPath: string

  @Column({ name: 'media_type', type: 'varchar', length: 20 })
  mediaType: 'PHOTO' | 'VIDEO'

  @Column({ name: 'file_size', type: 'bigint', nullable: true })
  fileSize: number

  @Column({ name: 'mime_type', length: 50, nullable: true })
  mimeType: string

  @Column({ name: 'duration', type: 'int', nullable: true })
  duration: number

  @Column({ type: 'int' })
  width: number

  @Column({ type: 'int' })
  height: number

  @Column({ name: 'taken_at', type: 'datetime' })
  takenAt: Date

  // 是否收藏（心形标记，家庭相册的"珍藏"）
  @Column({ name: 'is_favorite', type: 'boolean', default: false })
  isFavorite: boolean

  @Column({ type: 'int' })
  year: number

  @Column({ type: 'int' })
  month: number

  @Column({ type: 'int' })
  day: number

  @Column({ name: 'exif_data', type: 'jsonb', nullable: true })
  exifData: Record<string, any>

  @Column({ name: 'uploaded_by', type: 'uuid', nullable: true })
  uploadedBy: string

  /** 上传时所属家庭组，冗余存储以避免可见性查询每次都 JOIN users */
  @Index('IDX_media_family_id', ['familyId'])
  @Column({ name: 'family_id', type: 'varchar', nullable: true })
  familyId: string

  /** 可见性：PRIVATE 仅本人 / FAMILY 本组 / PUBLIC 所有人。由上传者所处状态决定 */
  @Index('IDX_media_visibility', ['visibility'])
  @Column({ name: 'visibility', type: 'varchar', length: 16, default: 'PRIVATE' })
  visibility: string

  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'uploaded_by' })
  uploader: User

  @Column({ name: 'album_id', type: 'uuid', nullable: true })
  albumId: string

  @ManyToOne(() => Album, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'album_id' })
  album: Album

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date
}
