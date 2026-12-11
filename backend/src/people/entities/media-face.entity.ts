import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm'
import { Media } from '@media/entities/media.entity'
import { Person, FaceBox } from './person.entity'

@Entity('media_faces')
@Index('IDX_media_faces_media_id', ['mediaId'])
@Index('IDX_media_faces_person_id', ['personId'])
export class MediaFace {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({ name: 'media_id', type: 'varchar', length: 64 })
  mediaId: string

  @ManyToOne(() => Media, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'media_id' })
  media: Media

  @Column({ name: 'person_id', type: 'varchar', length: 64, nullable: true })
  personId: string | null

  @ManyToOne(() => Person, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'person_id' })
  person: Person | null

  /** 归一化人脸框 [0..1]；手动补标背影/侧脸时可为 null */
  @Column({ name: 'box', type: 'jsonb', nullable: true })
  box: FaceBox | null

  /** 128 维人脸特征向量（四舍五入至 4 位小数节省存储） */
  @Column({ name: 'descriptor', type: 'jsonb', nullable: true })
  descriptor: number[] | null

  @Column({ name: 'confidence', type: 'float', nullable: true })
  confidence: number | null

  @Column({ name: 'source', type: 'varchar', length: 16, default: 'auto' })
  source: 'auto' | 'manual'

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date
}
