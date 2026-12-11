import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common'
import { DataSource, IsNull } from 'typeorm'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  statSync,
  unlinkSync,
} from 'fs'
import { isAbsolute, join, resolve, sep } from 'path'
import { randomUUID } from 'crypto'
import { Media } from '@media/entities/media.entity'
import { resolveDataDir } from '@common/utils/data-dir'

export type BackupSource = 'auto' | 'manual' | 'pre-migrate'

export interface BackupRecord {
  filename: string
  source: BackupSource
  sizeBytes: number
  createdAt: string
}

export interface HealthReport {
  status: 'healthy' | 'warning' | 'error'
  checkedAt: string
  messages: string[]
  database: {
    integrity: string
    dbBytes: number
    walBytes: number
    schemaVersion: number
    counts: {
      media: number | null
      notes: number | null
      albums: number | null
      families: number | null
      people: number | null
      milestones: number | null
    }
  }
  files: {
    checked: number
    missingOriginals: number
    missingThumbnails: number
    samples: string[]
  }
  storage: {
    uploadsBytes: number
    thumbnailsBytes: number
    databaseBytes: number
    backupsBytes: number
  }
  backups: BackupRecord[]
  daysSinceLastBackup: number | null
}

/** 快照文件名格式，下载/删除接口据此做白名单校验，杜绝 ../ 路径穿越 */
export const BACKUP_FILENAME_RE = /^memoir-(\d{8})-(\d{6})-(auto|manual|pre-migrate)\.db$/

const DEFAULT_KEEP = 7
const DEFAULT_INTERVAL_MS = 24 * 60 * 60 * 1000
const DEFAULT_INITIAL_DELAY_MS = 10 * 60 * 1000
const STALE_BACKUP_DAYS = 3

function stamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

function dirBytes(dir: string): number {
  let total = 0
  const walk = (p: string) => {
    let entries: string[]
    try {
      entries = readdirSync(p)
    } catch {
      return
    }
    for (const name of entries) {
      const full = join(p, name)
      try {
        const st = statSync(full)
        if (st.isDirectory()) walk(full)
        else if (st.isFile()) total += st.size
      } catch {
        // 扫描期间被并发删除的文件直接跳过
      }
    }
  }
  walk(dir)
  return total
}

/**
 * SQLite 在线热备与一键健康巡检。
 *
 * 数据库开启了 WAL，直接 copy 主库文件可能漏掉尚未 checkpoint 的事务；
 * 这里统一走 better-sqlite3 的 db.backup()（在线备份 API），先写临时文件
 * 再原子改名，中途断电也不会留下半截快照。
 */
@Injectable()
export class BackupHealthService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BackupHealthService.name)
  private initialTimer: ReturnType<typeof setTimeout> | null = null
  private intervalTimer: ReturnType<typeof setInterval> | null = null
  private running = false

  constructor(private readonly dataSource: DataSource) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test' || process.env.BACKUP_ENABLED === 'false') return
    const intervalMs = Math.max(
      60_000,
      Number(process.env.BACKUP_INTERVAL_MS) || DEFAULT_INTERVAL_MS,
    )
    const initialDelayMs = Math.max(
      1_000,
      Number(process.env.BACKUP_INITIAL_DELAY_MS) || DEFAULT_INITIAL_DELAY_MS,
    )

    this.initialTimer = setTimeout(() => {
      void this.createBackup('auto').catch((err) =>
        this.logger.warn(`定时热备失败: ${err?.message}`),
      )
      this.intervalTimer = setInterval(() => {
        void this.createBackup('auto').catch((err) =>
          this.logger.warn(`定时热备失败: ${err?.message}`),
        )
      }, intervalMs)
      this.intervalTimer.unref?.()
    }, initialDelayMs)
    this.initialTimer.unref?.()
  }

  onModuleDestroy() {
    if (this.initialTimer) {
      clearTimeout(this.initialTimer)
      this.initialTimer = null
    }
    if (this.intervalTimer) {
      clearInterval(this.intervalTimer)
      this.intervalTimer = null
    }
  }

  private backupDir(): string {
    return join(resolveDataDir(), 'backups')
  }

  private get rawDbPath(): string | null {
    const raw = this.dataSource.options.database
    if (typeof raw !== 'string' || raw === ':memory:') return null
    return isAbsolute(raw) ? raw : resolve(process.cwd(), raw)
  }

  private get sqlite(): any {
    return (this.dataSource.driver as any)?.databaseConnection
  }

  private toAbs(rel?: string | null): string | null {
    if (!rel || typeof rel !== 'string') return null
    const clean = rel.split(/[?#]/)[0].replace(/\\/g, '/').replace(/^\/+/, '')
    if (!clean) return null
    const base = resolveDataDir()
    const abs = resolve(base, clean)
    if (abs !== base && !abs.startsWith(base + sep)) return null
    return abs
  }

  /** 手动/定时/升级前保底：生成一份完整在线快照，并按时间滚动保留最近 N 份 */
  async createBackup(source: BackupSource = 'manual'): Promise<BackupRecord> {
    if (this.running) throw new ConflictException('已有备份任务在执行，请稍后重试')
    this.running = true
    try {
      const dir = this.backupDir()
      mkdirSync(dir, { recursive: true })
      const filename = `memoir-${stamp()}-${source}.db`
      const finalPath = join(dir, filename)
      const tmpPath = join(dir, `.${filename}.${randomUUID().slice(0, 8)}.tmp`)
      const db = this.sqlite
      if (!db || typeof db.backup !== 'function') {
        throw new ServiceUnavailableException('当前数据库驱动不支持在线热备')
      }

      try {
        await db.backup(tmpPath)
        // 同一秒内连点两次「立即热备」时文件名会相同；Windows 下 rename 到已存在文件会失败，
        // 这里先让同秒旧快照被新快照覆盖（内容一样新），保证按钮永不因重名报错。
        if (existsSync(finalPath)) unlinkSync(finalPath)
        renameSync(tmpPath, finalPath)
      } catch (err) {
        try {
          if (existsSync(tmpPath)) unlinkSync(tmpPath)
        } catch {
          // ignore temp cleanup failure
        }
        throw err
      }

      const records = this.listBackups()
      const keep = Math.max(1, Number(process.env.BACKUP_KEEP_COUNT) || DEFAULT_KEEP)
      for (const old of records.slice(keep)) {
        try {
          unlinkSync(join(dir, old.filename))
        } catch {
          // 忽略并发删除
        }
      }

      const st = statSync(finalPath)
      const record: BackupRecord = {
        filename,
        source,
        sizeBytes: st.size,
        createdAt: st.mtime.toISOString(),
      }
      this.logger.log(`数据库热备完成: ${filename} (${Math.round(st.size / 1024)} KB)`)
      return record
    } finally {
      this.running = false
    }
  }

  /** 按文件名倒序（最新在前）列出全部快照 */
  listBackups(): BackupRecord[] {
    const dir = this.backupDir()
    if (!existsSync(dir)) return []
    const out: BackupRecord[] = []
    for (const filename of readdirSync(dir)) {
      const match = BACKUP_FILENAME_RE.exec(filename)
      if (!match) continue
      try {
        const st = statSync(join(dir, filename))
        if (!st.isFile()) continue
        out.push({
          filename,
          source: match[3] as BackupSource,
          sizeBytes: st.size,
          createdAt: st.mtime.toISOString(),
        })
      } catch {
        // 忽略扫描期间消失的文件
      }
    }
    return out.sort((a, b) => b.filename.localeCompare(a.filename))
  }

  /** 下载接口使用：文件名必须命中白名单，返回绝对路径 */
  resolveBackupPath(filename: string): string {
    if (typeof filename !== 'string' || !BACKUP_FILENAME_RE.test(filename)) {
      throw new BadRequestException('非法的快照文件名')
    }
    const abs = join(this.backupDir(), filename)
    if (!existsSync(abs)) throw new NotFoundException('快照不存在')
    return abs
  }

  deleteBackup(filename: string): { deleted: true } {
    unlinkSync(this.resolveBackupPath(filename))
    return { deleted: true }
  }

  private async tableCount(table: string): Promise<number | null> {
    try {
      const rows = await this.dataSource.query(`SELECT COUNT(*) AS c FROM "${table}"`)
      return Number(rows?.[0]?.c ?? 0)
    } catch {
      return null
    }
  }

  /** 全量体检：结构完整性 + 文件齐全性 + 磁盘账本 + 快照时效 */
  async checkHealth(): Promise<HealthReport> {
    const db = this.sqlite
    let integrity = 'unknown'
    try {
      const rows = db.pragma('integrity_check')
      integrity = String(rows?.[0]?.integrity_check ?? 'unknown')
    } catch (e: any) {
      integrity = `校验失败: ${e?.message || 'unknown'}`
    }

    let schemaVersion = 0
    try {
      const rows = await this.dataSource.query('SELECT MAX(id) AS v FROM migrations')
      schemaVersion = Number(rows?.[0]?.v ?? 0) || 0
    } catch {
      // 全新空库尚未执行迁移，版本记为 0
    }

    const activeMediaCount = await (async () => {
      try {
        const rows = await this.dataSource.query(
          `SELECT COUNT(*) AS c FROM "media" WHERE "deleted_at" IS NULL`,
        )
        return Number(rows?.[0]?.c ?? 0)
      } catch {
        return this.tableCount('media')
      }
    })()

    const counts = {
      media: activeMediaCount,
      notes: await this.tableCount('notes'),
      albums: await this.tableCount('albums'),
      families: await this.tableCount('families'),
      people: await this.tableCount('people'),
      milestones: await this.tableCount('family_milestones'),
    }

    const fileInfo: HealthReport['files'] = {
      checked: 0,
      missingOriginals: 0,
      missingThumbnails: 0,
      samples: [],
    }
    try {
      const medias = await this.dataSource.manager.find(Media, {
        where: { deletedAt: IsNull() },
        select: { originalPath: true, thumbnailPath: true, thumbnails: true },
      })
      for (const m of medias) {
        const addMissing = (rel: string | null | undefined) => {
          const abs = this.toAbs(rel)
          if (!abs) return false
          fileInfo.checked++
          return !existsSync(abs)
        }
        if (addMissing(m.originalPath)) {
          fileInfo.missingOriginals++
          if (fileInfo.samples.length < 20) fileInfo.samples.push(m.originalPath || '')
        }
        let thumbs: unknown = m.thumbnails
        if (typeof thumbs === 'string') {
          try {
            thumbs = JSON.parse(thumbs)
          } catch {
            thumbs = null
          }
        }
        const thumbPaths: Array<string | null | undefined> = [m.thumbnailPath]
        if (thumbs && typeof thumbs === 'object') {
          thumbPaths.push(...Object.values(thumbs as Record<string, unknown>).map((v) => String(v)))
        }
        for (const p of [...new Set(thumbPaths)]) {
          if (addMissing(p)) {
            fileInfo.missingThumbnails++
            if (fileInfo.samples.length < 20) fileInfo.samples.push(String(p))
          }
        }
      }
    } catch {
      // 表不存在（空库）时跳过文件核对
    }

    const backups = this.listBackups()
    let dbBytes = 0
    let walBytes = 0
    const dbPath = this.rawDbPath
    if (dbPath) {
      for (const [p, key] of [
        [dbPath, 'db'],
        [`${dbPath}-wal`, 'wal'],
      ] as const) {
        try {
          if (existsSync(p)) {
            if (key === 'db') dbBytes = statSync(p).size
            else walBytes = statSync(p).size
          }
        } catch {
          // ignore
        }
      }
    }

    const storage: HealthReport['storage'] = {
      uploadsBytes: dirBytes(join(resolveDataDir(), 'uploads')),
      thumbnailsBytes: dirBytes(join(resolveDataDir(), 'thumbnails')),
      databaseBytes: dbBytes + walBytes,
      backupsBytes: dirBytes(this.backupDir()),
    }

    const last = backups[0]
    const daysSinceLastBackup = last
      ? Math.max(0, Math.floor((Date.now() - new Date(last.createdAt).getTime()) / 86_400_000))
      : null

    const messages: string[] = []
    let status: HealthReport['status'] = 'healthy'
    if (integrity !== 'ok') {
      status = 'error'
      messages.push(`数据库完整性校验未通过：${integrity}`)
    }
    if (fileInfo.missingOriginals > 0) {
      if (status !== 'error') status = 'warning'
      messages.push(`发现 ${fileInfo.missingOriginals} 张原图缺失，请检查磁盘文件是否被移动或删除`)
    }
    if (fileInfo.missingThumbnails > 0) {
      if (status !== 'error') status = 'warning'
      messages.push(`发现 ${fileInfo.missingThumbnails} 个缩略图缺失，重新上传对应照片可自动补齐`)
    }
    if (!backups.length) {
      if (status === 'healthy') status = 'warning'
      messages.push('尚无本地快照，建议立即热备一次')
    } else if (daysSinceLastBackup !== null && daysSinceLastBackup > STALE_BACKUP_DAYS) {
      if (status === 'healthy') status = 'warning'
      messages.push(`已 ${daysSinceLastBackup} 天未备份，建议立即热备一次`)
    }
    if (!messages.length) {
      messages.push('数据库结构完好，文件齐全，本地快照在有效期内')
    }

    return {
      status,
      checkedAt: new Date().toISOString(),
      messages,
      database: {
        integrity,
        dbBytes,
        walBytes,
        schemaVersion,
        counts,
      },
      files: fileInfo,
      storage,
      backups,
      daysSinceLastBackup,
    }
  }
}
