import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
  Unique,
} from 'typeorm'
import { Family } from './family.entity'

export enum FamilyRole {
  OWNER = 'OWNER',
  MEMBER = 'MEMBER',
}

/** 家庭成员关系（多对多）。唯一约束防止同一人重复加入同一组。 */
@Entity('family_members')
@Unique('UQ_family_member', ['familyId', 'userId'])
export class FamilyMember {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Index()
  @Column({ name: 'family_id', type: 'varchar' })
  familyId: string

  /** 查「我在哪个组」走这个索引 */
  @Index()
  @Column({ name: 'user_id', type: 'varchar' })
  userId: string

  @Column({ type: 'varchar', length: 16, default: FamilyRole.MEMBER })
  role: FamilyRole

  @CreateDateColumn({ name: 'joined_at' })
  joinedAt: Date

  @ManyToOne(() => Family, (f) => f.members, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'family_id' })
  family: Family
}
