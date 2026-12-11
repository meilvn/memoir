import 'reflect-metadata'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { DataSource } from 'typeorm'
import Database from 'better-sqlite3'
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync, existsSync, rmSync, readdirSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import { User } from '@users/entities/user.entity'
import { Media } from '@media/entities/media.entity'
import { Note } from '@notes/entities/note.entity'
import { Album } from '@albums/entities/album.entity'
import { AlbumMedia } from '@albums/entities/album-media.entity'
import { Family } from '@families/entities/family.entity'
import { FamilyMember } from '@families/entities/family-member.entity'
import { OperationLog } from '@logs/operation-log.entity'
import { FamilyMilestone } from '../src/milestones/entities/family-milestone.entity'
import { Person } from '../src/people/entities/person.entity'
import { MediaFace } from '../src/people/entities/media-face.entity'
import {
  BackupHealthService,
  BACKUP_FILENAME_RE,
} from '@common/maintenance/backup-health.service'
import { MigrationBootstrapService } from '@common/maintenance/migration-bootstrap.service'
import { RolesGuard } from '@common/guards/roles.guard'
import { AdminController } from '@admin/admin.controller'
import { migrations, MIGRATION_COUNT } from '../src/migrations'

const ENTITIES = [
  User, Media, Note, Album, AlbumMedia, Family, FamilyMember, OperationLog,
  FamilyMilestone, Person, MediaFace,
]

describe('V3-D 备份、健康巡检与迁移自检', () => {
  let tempDir: string
  let ds: DataSource
  let previousDataDir: string | undefined
  let previousNodeEnv: string | undefined

  beforeEach(async () => {
    tempDir = mkdtempSync(join(tmpdir(), 'memoir-v3d-'))
    previousDataDir = process.env.DATA_DIR
    previousNodeEnv = process.env.NODE_ENV
    process.env.DATA_DIR = tempDir
    mkdirSync(join(tempDir, 'uploads'), { recursive: true })
    mkdirSync(join(tempDir, 'thumbnails'), { recursive: true })
  })

  afterEach(async () => {
    if (ds?.isInitialized) await ds.destroy()
    if (previousDataDir === undefined) delete process.env.DATA_DIR
    else process.env.DATA_DIR = previousDataDir
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = previousNodeEnv
    if (tempDir && existsSync(tempDir)) rmSync(tempDir, { recursive: true, force: true })
  })

  function newDataSource(opts: { file?: string; withMigrations?: boolean; synchronize?: boolean } = {}) {
    return new DataSource({
      type: 'better-sqlite3' as any,
      database: opts.file || join(tempDir, 'family_memoir.db'),
      entities: ENTITIES,
      synchronize: Boolean(opts.synchronize),
      migrations: opts.withMigrations ? migrations : [],
    })
  }

  it('集中导出的 11 份迁移全部可重复执行且幂等', async () => {
    expect(MIGRATION_COUNT).toBe(11)
    ds = newDataSource({ withMigrations: true })
    await ds.initialize()

    const first = await ds.runMigrations()
    expect(first).toHaveLength(11)
    const second = await ds.runMigrations()
    expect(second).toHaveLength(0)
    expect(await ds.showMigrations()).toBe(false)

    const rows = await ds.query('SELECT COUNT(*) AS c FROM migrations')
    expect(Number(rows[0].c)).toBe(11)
  })

  it('在线热备产出可打开的快照，并按最新 7 份滚动清理', async () => {
    ds = newDataSource({ synchronize: true })
    await ds.initialize()
    await ds.manager.insert(User, {
      id: 'u-1',
      username: 'tester',
      email: 'tester@example.com',
      passwordHash: 'hash',
      role: 'ADMIN',
    })
    const service = new BackupHealthService(ds)

    const fresh = await service.createBackup('auto')
    expect(fresh.source).toBe('auto')
    expect(existsSync(join(tempDir, 'backups', fresh.filename))).toBe(true)

    // 伪造 8 份更早的快照，验证滚动清理只保留最近 7 份
    for (let i = 1; i <= 8; i++) {
      copyFileSync(
        join(tempDir, 'backups', fresh.filename),
        join(tempDir, 'backups', `memoir-2020010${i}-010101-auto.db`),
      )
    }
    expect(service.listBackups()).toHaveLength(9)

    const manual = await service.createBackup('manual')
    const list = service.listBackups()
    expect(list).toHaveLength(7)
    expect(list[0].filename).toBe(manual.filename)

    // 快照本身必须是完整可查询的 SQLite 文件
    const snapshot = new Database(join(tempDir, 'backups', manual.filename), { readonly: true })
    try {
      const rows = snapshot.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }
      expect(rows.c).toBe(1)
    } finally {
      snapshot.close()
    }
  }, 15000)

  it('健康巡检识别缺失的原图与缩略图，并统计磁盘占用与快照时效', async () => {
    ds = newDataSource({ synchronize: true })
    await ds.initialize()
    const service = new BackupHealthService(ds)

    writeFileSync(join(tempDir, 'uploads', 'keep.jpg'), 'x'.repeat(2048))
    await ds.manager.insert(User, {
      id: 'u-1',
      username: 'tester',
      email: 'tester@example.com',
      passwordHash: 'hash',
      role: 'ADMIN',
    })
    await ds.manager.save(
      Media,
      ds.manager.create(Media, {
        id: 'm-1',
        filename: 'keep.jpg',
        originalPath: '/uploads/keep.jpg',
        thumbnailPath: '/thumbnails/missing_s400.jpg',
        thumbnails: { s400: '/thumbnails/missing_s400.jpg' },
        mediaType: 'PHOTO',
        width: 800,
        height: 600,
        takenAt: new Date('2024-05-01T10:00:00Z'),
        year: 2024,
        month: 5,
        day: 1,
        uploadedBy: 'u-1',
      }),
    )
    // 已移入回收站的媒体即便原图缺失也不计入异常或活跃计数
    await ds.manager.save(
      Media,
      ds.manager.create(Media, {
        id: 'm-trashed',
        filename: 'trashed-missing.jpg',
        originalPath: '/uploads/trashed-missing.jpg',
        thumbnailPath: '/thumbnails/trashed-missing.jpg',
        mediaType: 'PHOTO',
        width: 800,
        height: 600,
        takenAt: new Date('2024-05-02T10:00:00Z'),
        year: 2024,
        month: 5,
        day: 2,
        uploadedBy: 'u-1',
        deletedAt: new Date(),
      }),
    )

    const report = await service.checkHealth()
    expect(report.status).toBe('warning')
    expect(report.database.integrity).toBe('ok')
    expect(report.files.missingOriginals).toBe(0)
    expect(report.files.missingThumbnails).toBeGreaterThan(0)
    expect(report.files.samples.join(' ')).toContain('missing_s400.jpg')
    expect(report.files.samples.join(' ')).not.toContain('trashed-missing.jpg')
    expect(report.storage.uploadsBytes).toBeGreaterThanOrEqual(2048)
    expect(report.database.counts.media).toBe(1)
    expect(report.messages.join(' ')).toContain('尚无本地快照')
    expect(report.daysSinceLastBackup).toBeNull()

    await service.createBackup('manual')
    const after = await service.checkHealth()
    expect(after.daysSinceLastBackup).toBe(0)
    expect(after.storage.backupsBytes).toBeGreaterThan(0)
  })

  it('快照文件名白名单拦截路径穿越，下载/删除只接受合法文件名', async () => {
    ds = newDataSource({ synchronize: true })
    await ds.initialize()
    const service = new BackupHealthService(ds)
    const record = await service.createBackup('manual')

    expect(BACKUP_FILENAME_RE.test(record.filename)).toBe(true)
    expect(() => service.resolveBackupPath('../../etc/passwd')).toThrow(BadRequestException)
    expect(() => service.resolveBackupPath('memoir-20240101-000000-auto.db.exe')).toThrow(
      BadRequestException,
    )
    expect(service.resolveBackupPath(record.filename)).toBe(
      join(tempDir, 'backups', record.filename),
    )
    expect(service.deleteBackup(record.filename)).toEqual({ deleted: true })
    expect(service.listBackups()).toHaveLength(0)
  })

  it('管理员接口受 @Roles(ADMIN) 保护，普通成员被 RolesGuard 拒绝', () => {
    const roles = Reflect.getMetadata('roles', AdminController)
    expect(roles).toEqual(['ADMIN'])

    const guard = new RolesGuard(new Reflector())
    const makeCtx = (role?: string) =>
      ({
        getHandler: () => () => {},
        getClass: () => AdminController,
        switchToHttp: () => ({ getRequest: () => ({ user: role ? { role } : undefined }) }),
      }) as any

    expect(() => guard.canActivate(makeCtx('MEMBER'))).toThrow(ForbiddenException)
    expect(() => guard.canActivate(makeCtx('USER'))).toThrow(ForbiddenException)
    expect(() => guard.canActivate(makeCtx())).toThrow(ForbiddenException)
    expect(guard.canActivate(makeCtx('ADMIN'))).toBe(true)
  })

  it('老库升级前自动拍 pre-migrate 保底快照，再补齐剩余迁移', async () => {
    const dbFile = join(tempDir, 'upgrade.db')
    const old = new DataSource({
      type: 'better-sqlite3' as any,
      database: dbFile,
      entities: ENTITIES,
      synchronize: false,
      migrations: migrations.slice(0, 3),
    })
    await old.initialize()
    try {
      await old.runMigrations()
      // 老库只有基线列，用原生 SQL 插入，避免依赖后续迁移才新增的字段
      await old.query(
        `INSERT INTO users (id, username, email, password_hash, role) VALUES (?, ?, ?, ?, ?)`,
        ['legacy-user', 'legacy', 'legacy@example.com', 'hash', 'ADMIN'],
      )
    } finally {
      await old.destroy()
    }

    ds = new DataSource({
      type: 'better-sqlite3' as any,
      database: dbFile,
      entities: ENTITIES,
      synchronize: false,
      migrations,
    })
    await ds.initialize()
    const backup = new BackupHealthService(ds)
    const bootstrap = new MigrationBootstrapService(ds, backup)

    process.env.NODE_ENV = 'production'
    process.env.DB_AUTO_MIGRATE = 'true'
    await bootstrap.onModuleInit()

    const snapshots = backup.listBackups()
    expect(snapshots.some((s) => s.source === 'pre-migrate')).toBe(true)
    const rows = await ds.query('SELECT COUNT(*) AS c FROM migrations')
    expect(Number(rows[0].c)).toBe(MIGRATION_COUNT)
    expect(await ds.showMigrations()).toBe(false)

    // 升级不能丢老数据
    const users = await ds.query('SELECT id FROM users')
    expect(users[0].id).toBe('legacy-user')

    // 再次自检应跳过，不重复生成快照
    const countBefore = backup.listBackups().length
    await bootstrap.onModuleInit()
    expect(backup.listBackups()).toHaveLength(countBefore)
  })

  it('并发热备抛出 ConflictException (409)，热备失败时自动清理 .tmp 临时文件', async () => {
    ds = newDataSource({ synchronize: true })
    await ds.initialize()
    const service = new BackupHealthService(ds)
    const conn = (ds.driver as any).databaseConnection
    const origBackup = conn.backup.bind(conn)

    let releaseFirst!: () => void
    const firstGate = new Promise<void>((r) => {
      releaseFirst = r
    })

    conn.backup = async (target: string) => {
      await firstGate
      return origBackup(target)
    }
    const p1 = service.createBackup('manual')
    await expect(service.createBackup('manual')).rejects.toBeInstanceOf(ConflictException)
    releaseFirst()
    await p1

    // 模拟写入 .tmp 后异常中断，验证不残留临时文件
    conn.backup = async (target: string) => {
      writeFileSync(target, 'partial-tmp')
      throw new Error('disk full')
    }
    await expect(service.createBackup('manual')).rejects.toThrow('disk full')
    const leftovers = readdirSync(join(tempDir, 'backups')).filter((f) => f.endsWith('.tmp'))
    expect(leftovers).toEqual([])
  })
})
