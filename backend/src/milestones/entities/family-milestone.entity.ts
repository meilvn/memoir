import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm'

export type MilestoneKind = 'birthday' | 'anniversary' | 'custom'

@Entity('family_milestones')
@Index('IDX_family_milestones_family_id', ['familyId'])
@Index('IDX_family_milestones_created_by', ['createdBy'])
export class FamilyMilestone {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({ name: 'family_id', type: 'varchar', length: 64, nullable: true })
  familyId: string | null

  @Column({ name: 'created_by', type: 'varchar', length: 64, nullable: true })
  createdBy: string | null

  @Column({ name: 'title', type: 'varchar', length: 80 })
  title: string

  /** YYYY-MM-DD，存纯日期串避免跨时区日期漂移 */
  @Column({ name: 'milestone_date', type: 'varchar', length: 10 })
  milestoneDate: string

  @Column({ name: 'kind', type: 'varchar', length: 24, default: 'anniversary' })
  kind: MilestoneKind

  @Column({ name: 'repeat_yearly', type: 'boolean', default: true })
  repeatYearly: boolean

  @Column({ name: 'note', type: 'text', nullable: true })
  note: string | null

  @Column({ name: 'cover_media_id', type: 'varchar', length: 64, nullable: true })
  coverMediaId: string | null

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date
}
