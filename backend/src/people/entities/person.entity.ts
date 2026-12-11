import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm'

export interface FaceBox {
  x: number
  y: number
  width: number
  height: number
}

@Entity('people')
@Index('IDX_people_family_id', ['familyId'])
@Index('IDX_people_owner_id', ['ownerId'])
export class Person {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({ name: 'family_id', type: 'varchar', length: 64, nullable: true })
  familyId: string | null

  /** 无家庭组时的个人归属隔离键 */
  @Column({ name: 'owner_id', type: 'varchar', length: 64, nullable: true })
  ownerId: string | null

  /** 空串表示尚未命名的人物自动聚类分组 */
  @Column({ name: 'name', type: 'varchar', length: 64, default: '' })
  name: string

  @Column({ name: 'cover_media_id', type: 'varchar', length: 64, nullable: true })
  coverMediaId: string | null

  /** 归一化头像框 [0..1] { x, y, width, height }，前端直接裁切呈现人物头像 */
  @Column({ name: 'cover_box', type: 'jsonb', nullable: true })
  coverBox: FaceBox | null

  /** 128 维聚类均值特征向量（仅用于本地欧氏距离比对，不可还原原图） */
  @Column({ name: 'avg_descriptor', type: 'jsonb', nullable: true })
  avgDescriptor: number[] | null

  @Column({ name: 'is_hidden', type: 'boolean', default: false })
  isHidden: boolean

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date
}
