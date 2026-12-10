import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm'
import { Media } from '../../media/entities/media.entity'
import { User } from '../../users/entities/user.entity'

/** 照片下的家人故事接龙 / 补充记忆 */
@Entity('media_comments')
@Index('IDX_media_comments_media_id', ['mediaId'])
export class MediaComment {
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

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date
}
