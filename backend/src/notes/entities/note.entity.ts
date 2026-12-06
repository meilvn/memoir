import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn, Index } from 'typeorm'
import { Media } from '../../media/entities/media.entity'
import { User } from '../../users/entities/user.entity'

// 一个媒体只能有一条备注（故事）。数据库层加唯一约束，而不只是在 service 里 findOne 判重：
// 「先查后插」在并发下会让两个请求同时判定"不存在"，最终插入两条，
// 之后 findByMedia 的 findOne 可能读到旧的那条，表现为"刚写的故事看不到"。
@Entity('notes')
@Index('UQ_notes_media_id', ['mediaId'], { unique: true })
export class Note {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({ name: 'media_id', type: 'uuid' })
  mediaId: string

  @ManyToOne(() => Media, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'media_id' })
  media: Media

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User

  @Column({ type: 'text' })
  content: string

  @Column({ type: 'varchar', length: 20, nullable: true })
  mood: string | null

  @Column({ name: 'tags', type: 'jsonb', nullable: true })
  tags: string[]

  // 故事附加照片（最多 8 张；封面仍是 mediaId，总计最多 9 张）
  @Column({ name: 'extra_media_ids', type: 'jsonb', nullable: true })
  extraMediaIds: string[] | null

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date
}
