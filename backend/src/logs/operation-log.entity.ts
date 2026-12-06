import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm'

@Entity('operation_logs')
export class OperationLog {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Index()
  @Column({ name: 'user_id', type: 'varchar', length: 36, nullable: true })
  userId: string | null

  // 操作时的用户名快照，用户改名/删除后仍可追溯
  @Column({ name: 'username', type: 'varchar', length: 50, nullable: true })
  username: string | null

  @Index()
  @Column({ type: 'varchar', length: 30 })
  module: string

  @Index()
  @Column({ type: 'varchar', length: 30 })
  action: string

  @Column({ type: 'varchar', length: 10 })
  method: string

  @Column({ type: 'varchar', length: 255 })
  path: string

  @Column({ name: 'target_id', type: 'varchar', length: 36, nullable: true })
  targetId: string | null

  // 请求体快照（已脱敏），SQLite 无原生 JSON，存 text
  @Column({ name: 'request_body', type: 'text', nullable: true })
  requestBody: string | null

  @Column({ type: 'boolean', default: true })
  success: boolean

  @Column({ name: 'status_code', type: 'int' })
  statusCode: number

  @Column({ name: 'error_message', type: 'varchar', length: 500, nullable: true })
  errorMessage: string | null

  @Column({ type: 'varchar', length: 45, nullable: true })
  ip: string | null

  @Column({ name: 'user_agent', type: 'varchar', length: 255, nullable: true })
  userAgent: string | null

  @Index()
  @Column({ name: 'trace_id', type: 'varchar', length: 36, nullable: true })
  traceId: string | null

  @Index()
  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date
}
