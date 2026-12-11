import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn, Index } from 'typeorm'
import { User } from '../../users/entities/user.entity'
import { Album } from '@albums/entities/album.entity'

// 时间线/年月视图、相册详情、收藏筛选都建立对应索引，避免全表扫描
@Entity('media')
@Index('IDX_media_taken_at', ['takenAt'])
@Index('IDX_media_year_month_day', ['year', 'month', 'day'])
@Index('IDX_media_album_id', ['albumId'])
@Index('IDX_media_is_favorite', ['isFavorite'])
@Index('IDX_media_deleted_at', ['deletedAt'])
@Index('IDX_media_content_hash', ['contentHash'])
export class Media {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({ name: 'filename', length: 255 })
  filename: string

  @Column({ name: 'original_path', length: 500 })
  originalPath: string

  @Column({ name: 'thumbnail_path', length: 500 })
  thumbnailPath: string

  // 多档缩略图路径 { s200, s400, s800, s1600 }；老数据为 null，前端回退 thumbnailPath / originalPath
  @Column({ name: 'thumbnails', type: 'jsonb', nullable: true })
  thumbnails: Record<string, string> | null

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

  // ===== 本地 AI 打标结果（pyimgtag / 本地视觉模型），原图不进 LLM =====
  // PENDING 待打标 / DONE 已完成 / FAILED 失败（可重试）
  @Column({ name: 'tag_status', type: 'varchar', length: 16, default: 'PENDING' })
  tagStatus: 'PENDING' | 'DONE' | 'FAILED'

  // AI 标签数组；人工标签仍在 notes.tags，两者分开存储
  @Column({ name: 'ai_tags', type: 'jsonb', nullable: true })
  aiTags: string[] | null

  @Column({ name: 'scene_summary', type: 'text', nullable: true })
  sceneSummary: string | null

  @Column({ name: 'scene_category', type: 'varchar', length: 32, nullable: true })
  sceneCategory: string | null

  @Column({ name: 'emotional_tone', type: 'varchar', length: 16, nullable: true })
  emotionalTone: string | null

  // { city, country, lat, lon }，仅来自 EXIF GPS 反查，不做猜测
  @Column({ name: 'location', type: 'jsonb', nullable: true })
  location: Record<string, any> | null

  @Column({ name: 'significance', type: 'varchar', length: 16, nullable: true })
  significance: string | null

  @Column({ name: 'tagged_at', type: 'datetime', nullable: true })
  taggedAt: Date | null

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

  /** 内容 SHA-256 哈希，用于上传去重检测 */
  @Column({ name: 'content_hash', type: 'varchar', length: 64, nullable: true })
  contentHash: string | null

  /** 软删除时间：非空表示在回收站中（默认保留 30 天后由定时任务彻底清理） */
  @Column({ name: 'deleted_at', type: 'datetime', nullable: true })
  deletedAt: Date | null

  /** 本地离线人脸扫描时间：非空表示已完成扫描（含 0 人脸的风景照），支持增量扫描 */
  @Column({ name: 'face_scanned_at', type: 'datetime', nullable: true })
  faceScannedAt: Date | null

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date
}
