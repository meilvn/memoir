import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn, OneToMany } from 'typeorm'
import { User } from '../../users/entities/user.entity'
import { Media } from '../../media/entities/media.entity'

@Entity('albums')
export class Album {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({ name: 'name', length: 120 })
  name: string

  @Column({ name: 'description', length: 500, nullable: true })
  description: string

  @Column({ name: 'cover_path', length: 500, nullable: true })
  coverPath: string

  @Column({ name: 'is_public', type: 'boolean', default: false })
  isPublic: boolean

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy: string

  /** 所属家庭组，决定相册的可见范围 */
  @Column({ name: 'family_id', type: 'varchar', nullable: true })
  familyId: string

  @ManyToOne(() => User, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'created_by' })
  creator: User

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date

  @OneToMany(() => Media, (m) => m.album) // 第二个参数建立了“反向引用”，TypeORM 由此知道该用 Media.album 对应的外键来关联，也就是@JoinColumn({ name: 'album_id' })
  media: Media[]
}
