import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common'
import { DataSource, In } from 'typeorm'
import { readdirSync, statSync, unlinkSync, rmdirSync, existsSync } from 'fs'
import { join, relative } from 'path'
import { Media } from '@media/entities/media.entity'
import { User } from '@users/entities/user.entity'
import { Album } from '@albums/entities/album.entity'
import { resolveDataDir } from '@common/utils/data-dir'

export interface OrphanSweepOptions {
  dryRun?: boolean
  graceMs?: number
  baseDir?: string
}

export interface OrphanSweepReport {
  dryRun: boolean
  purgedTrash: number
  scanned: number
  kept: number
  skippedRecent: number
  deleted: number
  reclaimedBytes: number
  orphans: string[]
  errors: string[]
}

const DEFAULT_INTERVAL_MS = 24 * 60 * 60 * 1000 // 每 24 小时执行一次
const DEFAULT_INITIAL_DELAY_MS = 5 * 60 * 1000 // 启动 5 分钟后首次清扫，不拖慢冷启动
const DEFAULT_GRACE_MS = 30 * 60 * 1000 // 30 分钟宽限期：绝不误删正在上传/转码中的新文件
const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000 // 回收站 30 天自动彻底清理

function normalizeRelPath(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed || /^https?:\/\//i.test(trimmed)) return null
  const clean = trimmed.split(/[?#]/)[0].replace(/\\/g, '/').replace(/^\/+/, '')
  return clean || null
}

/**
 * 孤儿文件定时清扫服务：
 * 定期扫描 uploads/ 与 thumbnails/，清理数据库（media / users / albums）已无引用的残留文件，
 * 并回收空目录。通过宽限期（默认 30 分钟）保护正在上传或生成缩略图中的文件。
 */
@Injectable()
export class OrphanCleanupService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OrphanCleanupService.name)
  private initialTimer: ReturnType<typeof setTimeout> | null = null
  private intervalTimer: ReturnType<typeof setInterval> | null = null
  private running = false

  constructor(private readonly dataSource: DataSource) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test' || process.env.ORPHAN_CLEANUP_ENABLED === 'false') {
      return
    }
    const intervalMs = Math.max(
      60_000,
      Number(process.env.ORPHAN_CLEANUP_INTERVAL_MS) || DEFAULT_INTERVAL_MS,
    )
    const initialDelayMs = Math.max(
      1_000,
      Number(process.env.ORPHAN_CLEANUP_INITIAL_DELAY_MS) || DEFAULT_INITIAL_DELAY_MS,
    )

    this.initialTimer = setTimeout(() => {
      void this.sweep().catch((err) => this.logger.warn(`孤儿文件定时清扫失败: ${err?.message}`))
      this.intervalTimer = setInterval(() => {
        void this.sweep().catch((err) => this.logger.warn(`孤儿文件定时清扫失败: ${err?.message}`))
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

  private async collectReferencedPaths(): Promise<Set<string>> {
    const refs = new Set<string>()
    const add = (p?: string | null) => {
      const norm = normalizeRelPath(p)
      if (norm) refs.add(norm)
    }

    const medias = await this.dataSource.manager.find(Media, {
      select: { originalPath: true, thumbnailPath: true, thumbnails: true },
    })
    for (const m of medias) {
      add(m.originalPath)
      add(m.thumbnailPath)
      let thumbs = m.thumbnails as any
      if (typeof thumbs === 'string') {
        try {
          thumbs = JSON.parse(thumbs)
        } catch {
          thumbs = null
        }
      }
      if (thumbs && typeof thumbs === 'object') {
        for (const v of Object.values(thumbs)) {
          if (typeof v === 'string') add(v)
        }
      }
    }

    const users = await this.dataSource.manager.find(User, {
      select: { avatarUrl: true },
    })
    for (const u of users) add(u.avatarUrl)

    const albums = await this.dataSource.manager.find(Album, {
      select: { coverPath: true },
    })
    for (const a of albums) add(a.coverPath)

    return refs
  }

  private walkFiles(dir: string, out: string[]) {
    if (!existsSync(dir)) return
    let entries: string[]
    try {
      entries = readdirSync(dir)
    } catch {
      return
    }
    for (const name of entries) {
      const full = join(dir, name)
      try {
        const st = statSync(full)
        if (st.isDirectory()) {
          this.walkFiles(full, out)
        } else if (st.isFile()) {
          out.push(full)
        }
      } catch {
        // 扫描期间并发删除的文件直接跳过
      }
    }
  }

  private pruneEmptyDirs(dir: string, protectedDirs: Set<string>) {
    if (!existsSync(dir)) return
    let entries: string[]
    try {
      entries = readdirSync(dir)
    } catch {
      return
    }
    for (const name of entries) {
      const full = join(dir, name)
      try {
        if (statSync(full).isDirectory()) {
          this.pruneEmptyDirs(full, protectedDirs)
        }
      } catch {
        // ignore
      }
    }
    if (protectedDirs.has(dir)) return
    try {
      if (readdirSync(dir).length === 0) {
        rmdirSync(dir)
      }
    } catch {
      // ignore non-empty or permission error
    }
  }

  async sweep(options: OrphanSweepOptions = {}): Promise<OrphanSweepReport> {
    const dryRun = Boolean(options.dryRun)
    const graceMs =
      options.graceMs !== undefined
        ? Math.max(0, options.graceMs)
        : Math.max(0, Number(process.env.ORPHAN_CLEANUP_GRACE_MS) || DEFAULT_GRACE_MS)
    const baseDir = options.baseDir || resolveDataDir()

    const report: OrphanSweepReport = {
      dryRun,
      purgedTrash: 0,
      scanned: 0,
      kept: 0,
      skippedRecent: 0,
      deleted: 0,
      reclaimedBytes: 0,
      orphans: [],
      errors: [],
    }

    if (this.running) {
      this.logger.warn('已有孤儿文件清扫任务在运行中，跳过本次触发')
      return report
    }

    this.running = true
    try {
      // 1) 先清理回收站中超过 30 天的过期记录（仅删库，对应磁盘文件在随后的孤儿扫描或此处一并回收）
      const cutoff = new Date(Date.now() - TRASH_RETENTION_MS)
      const expired = await this.dataSource.manager
        .createQueryBuilder(Media, 'm')
        .select(['m.id', 'm.originalPath', 'm.thumbnailPath', 'm.thumbnails'])
        .where('m.deleted_at IS NOT NULL')
        .andWhere('m.deleted_at < :cutoff', { cutoff })
        .getMany()

      report.purgedTrash = expired.length
      if (!dryRun && expired.length) {
        await this.dataSource.manager.delete(Media, { id: In(expired.map((m) => m.id)) })
        for (const m of expired) {
          const ps = [m.originalPath, m.thumbnailPath].filter(Boolean)
          if (m.thumbnails && typeof m.thumbnails === 'object') ps.push(...Object.values(m.thumbnails))
          for (const p of [...new Set(ps)]) {
            const rel = normalizeRelPath(p)
            if (!rel) continue
            try {
              const abs = join(baseDir, ...rel.split('/'))
              if (existsSync(abs)) {
                report.reclaimedBytes += statSync(abs).size
                unlinkSync(abs)
              }
            } catch {
              // 忽略并发删除
            }
          }
        }
      }

      const refs = await this.collectReferencedPaths()
      const roots = [join(baseDir, 'uploads'), join(baseDir, 'thumbnails')]
      const files: string[] = []
      for (const root of roots) this.walkFiles(root, files)

      const now = Date.now()
      for (const absPath of files) {
        report.scanned++
        const rel = normalizeRelPath(relative(baseDir, absPath))
        if (!rel) continue

        if (refs.has(rel)) {
          report.kept++
          continue
        }

        let st
        try {
          st = statSync(absPath)
        } catch {
          continue
        }

        if (now - st.mtimeMs < graceMs) {
          report.skippedRecent++
          continue
        }

        report.orphans.push(rel)
        report.reclaimedBytes += st.size
        if (!dryRun) {
          try {
            unlinkSync(absPath)
            report.deleted++
          } catch (e: any) {
            if (e?.code !== 'ENOENT') {
              const msg = `${rel}: ${e?.message || 'unlink failed'}`
              report.errors.push(msg)
              this.logger.warn(`清理孤儿文件失败 ${msg}`)
            }
          }
        }
      }

      if (!dryRun && report.deleted > 0) {
        const protectedDirs = new Set([
          join(baseDir, 'uploads'),
          join(baseDir, 'uploads', 'avatars'),
          join(baseDir, 'thumbnails'),
        ])
        for (const root of roots) this.pruneEmptyDirs(root, protectedDirs)
      }

      this.logger.log(
        `孤儿文件清扫完成 (${dryRun ? 'dryRun' : 'live'}): 扫描 ${report.scanned}，保留 ${report.kept}，宽限跳过 ${report.skippedRecent}，${dryRun ? '发现' : '清理'} ${report.orphans.length}（释放 ${Math.round(report.reclaimedBytes / 1024)} KB）`,
      )
      return report
    } finally {
      this.running = false
    }
  }
}
