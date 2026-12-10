import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  Index,
} from 'typeorm'
import { FamilyMember } from './family-member.entity'

/** 家庭组。照片/相册的可见性以组为边界。 */
@Entity('families')
export class Family {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({ length: 50 })
  name: string

  /** 创建者，同时是唯一 OWNER 的来源 */
  @Index()
  @Column({ name: 'owner_id', type: 'varchar' })
  ownerId: string

  /** 家庭组邀请短码（7 天有效，可随时刷新） */
  @Index('UQ_families_invite_code', { unique: true })
  @Column({ name: 'invite_code', type: 'varchar', length: 16, nullable: true })
  inviteCode: string | null

  @Column({ name: 'invite_expires_at', type: 'datetime', nullable: true })
  inviteExpiresAt: Date | null

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date

  @OneToMany(() => FamilyMember, (m) => m.family)
  members: FamilyMember[]
}
