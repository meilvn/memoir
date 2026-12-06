import { Injectable, Inject, BadRequestException, NotFoundException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository, Brackets } from 'typeorm'
import { createWriteStream, mkdirSync, existsSync, unlinkSync, copyFileSync, renameSync } from 'fs'
import { extname, join } from 'path'
import { randomUUID } from 'crypto'
import sharp from 'sharp'
import exifr from 'exifr'
import ffmpeg, { ffprobe } from 'fluent-ffmpeg'
import { Media } from '@media/entities/media.entity'
import { Note } from '@notes/entities/note.entity'
import { QueryMediaDto } from '@media/dto/query-media.dto'

const UPLOAD_DIR = join(process.cwd(), 'uploads')
const THUMB_DIR = join(process.cwd(), 'thumbnails')
const THUMB_WIDTH = 400

function ensureDir(dir: string) {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
}

function isVideo(mimeType: string) {
  return mimeType.startsWith('video/')
}

function toStr(v: string | number) {
  return typeof v === 'number' ? String(v) : v
}

@Injectable()
export class MediaService {
  constructor(
    @InjectRepository(Media)
    private mediaRepository: Repository<Media>,
  ) {
    ensureDir(UPLOAD_DIR)
    ensureDir(THUMB_DIR)
  }

  async upload(file: Express.Multer.File, uploadedBy: string) {
    const video = isVideo(file.mimetype)

    const ext = extname(file.originalname)
    const safeName = `${Date.now()}_${randomUUID().slice(0, 8)}${ext}`

    // First copy to temp so we can read EXIF/dimensions
    const tmpDir = join(UPLOAD_DIR, 'tmp')
    ensureDir(tmpDir)
    const tmpPath = join(tmpDir, safeName)
    copyFileSync(file.path, tmpPath)

    let width = 0
    let height = 0
    let duration: number | null = null
    let exifData: Record<string, any> = {}
    let takenAt = new Date()

    // Get dimensions
    try {
      const meta = await sharp(tmpPath).metadata()
      width = meta.width || 0
      height = meta.height || 0
    } catch {
      // video or unsupported
    }

    // Video: get duration via ffprobe
    if (video) {
      duration = await new Promise<number>((resolve) => {
        ffprobe(tmpPath, (err, info) => {
          resolve(err ? 0 : Math.round((info as any)?.format?.duration || 0))
        })
      })
    }

    // EXIF - extract takenAt if available
    try {
      const parsed = await exifr.parse(tmpPath, { pick: ['dateTimeOriginal', 'createDate', 'modifyDate'] }) || {}
      exifData = parsed
      if (parsed.dateTimeOriginal) takenAt = new Date(parsed.dateTimeOriginal)
      else if (parsed.createDate) takenAt = new Date(parsed.createDate)
      else if (parsed.modifyDate) takenAt = new Date(parsed.modifyDate)
    } catch {
      // no exif
    }

    const year = takenAt.getFullYear()
    const month = String(takenAt.getMonth() + 1).padStart(2, '0')
    const day = String(takenAt.getDate()).padStart(2, '0')

    const relDir = join(`${year}`, month, day)
    const absDir = join(UPLOAD_DIR, toStr(year), toStr(month), toStr(day))
    ensureDir(absDir)

    const absPath = join(absDir, safeName)
    renameSync(tmpPath, absPath)

    // Generate thumbnail
    const thumbRelDir = join(`${year}`, month, day)
    const thumbAbsDir = join(THUMB_DIR, toStr(year), toStr(month), toStr(day))
    ensureDir(thumbAbsDir)
    const thumbName = safeName.replace(ext, '_thumb.jpg')
    const thumbAbsPath = join(thumbAbsDir, thumbName)

    if (video) {
      await new Promise<void>((resolve) => {
        ffmpeg(absPath)
          .screenshots({ count: 1, size: `${THUMB_WIDTH}x?`, filename: thumbAbsPath })
          .on('end', () => resolve())
          .on('error', () => resolve())
      })
    } else {
      await sharp(absPath)
        .resize(THUMB_WIDTH, null, { withoutEnlargement: true })
        .jpeg({ quality: 80 })
        .toFile(thumbAbsPath)
    }

    const media = this.mediaRepository.create({
      filename: safeName,
      originalPath: `/uploads/${relDir.replace(/\\/g, '/')}/${safeName}`,
      thumbnailPath: `/thumbnails/${thumbRelDir.replace(/\\/g, '/')}/${thumbName}`,
      mediaType: video ? 'VIDEO' : 'PHOTO',
      fileSize: file.size,
      mimeType: file.mimetype,
      duration: duration || 0,
      width,
      height,
      takenAt,
      year,
      month: Number(month),
      day: Number(day),
      exifData,
      uploadedBy,
    })

    const saved = await this.mediaRepository.save(media)

    // Cleanup multer temp file
    try { unlinkSync(file.path) } catch {}
    try { unlinkSync(tmpPath) } catch {}

    return saved
  }

  async findAll(dto: QueryMediaDto) {
    const qb = this.mediaRepository.createQueryBuilder('m').orderBy('m.taken_at', 'DESC')

    if (dto.year) qb.andWhere('m.year = :year', { year: dto.year })
    if (dto.month) qb.andWhere('m.month = :month', { month: dto.month })
    if (dto.day) qb.andWhere('m.day = :day', { day: dto.day })
    if (dto.albumId) qb.andWhere('m.album_id = :albumId', { albumId: dto.albumId })
    if (dto.mediaType) qb.andWhere('m.media_type = :mediaType', { mediaType: dto.mediaType })
    if (dto.favorite) qb.andWhere('m.is_favorite = 1')
    if (dto.startDate) qb.andWhere('m.taken_at >= :start', { start: dto.startDate })
    if (dto.endDate) qb.andWhere('m.taken_at <= :end', { end: dto.endDate })

    // 关键词搜索：文件名 + 备注内容 + 备注标签 + 心情（LEFT JOIN 保证无备注的媒体也能匹配文件名）
    let joined = false
    if (dto.keyword?.trim() || dto.tag) {
      qb.leftJoin(Note, 'n', 'n.media_id = m.id')
      joined = true
    }

    if (dto.keyword?.trim()) {
      const kw = `%${dto.keyword.trim()}%`
      qb.andWhere(
        new Brackets((w) => {
          w.where('m.filename LIKE :kw', { kw })
            .orWhere('n.content LIKE :kw', { kw })
            .orWhere('n.tags LIKE :kw', { kw })
            .orWhere('n.mood LIKE :kw', { kw })
        }),
      )
    }

    // 按标签精确筛选：tags 是 SQLite JSONB 二进制列，LIKE 无法可靠匹配，
    // 故先在 JS 侧取出含该标签的 media_id 再用 IN 查询（相册规模下成本可忽略）
    if (dto.tag) {
      const notes = await this.mediaRepository.manager.find(Note, {
        select: { mediaId: true, tags: true },
      })
      const ids = notes.filter((n) => (n.tags || []).includes(dto.tag as string)).map((n) => n.mediaId)
      if (!ids.length) {
        return { items: [], total: 0, page: dto.page || 1, limit: dto.limit || 30, totalPages: 0 }
      }
      qb.andWhere('m.id IN (:...ids)', { ids })
    }

    const page = dto.page || 1
    const limit = dto.limit || 30
    qb.skip((page - 1) * limit).take(limit)

    const [items, total] = await qb.getManyAndCount()
    return { items, total, page, limit, totalPages: Math.ceil(total / limit) }
  }

  // 收藏/取消收藏：切换布尔值并返回最新状态
  async toggleFavorite(id: string) {
    const media = await this.findOne(id)
    media.isFavorite = !media.isFavorite
    const saved = await this.mediaRepository.save(media)
    return { id: saved.id, isFavorite: saved.isFavorite }
  }

  async findOne(id: string) {
    const media = await this.mediaRepository.findOne({ where: { id } })
    if (!media) throw new NotFoundException('媒体不存在')
    return media
  }

  async getTimeline() {
    return this.mediaRepository
      .createQueryBuilder('m')
      .select('DISTINCT m.year', 'year')
      .addSelect('COUNT(*)', 'count')
      .groupBy('m.year')
      .orderBy('m.year', 'DESC')
      .getRawMany()
  }

  async getYears() {
    const result = await this.mediaRepository
      .createQueryBuilder('m')
      .select('DISTINCT m.year', 'year')
      .orderBy('m.year', 'DESC')
      .getRawMany()
    return result.map((r: any) => r.year)
  }

  // 历史上的今天：与今天同月日的往年媒体（不含当年），按年份倒序
  async getOnThisDay() {
    const now = new Date()
    const md = `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    return this.mediaRepository
      .createQueryBuilder('m')
      .where(`strftime('%m-%d', m.taken_at) = :md`, { md })
      .andWhere('m.year <> :year', { year: now.getFullYear() })
      .orderBy('m.taken_at', 'DESC')
      .getMany()
  }

  // 统计洞察：总量、类型、收藏、存储、年度分布、月度活跃、标签数、时间跨度
  async getStats() {
    const row = async (sql: string, ...args: any[]) =>
      (await this.mediaRepository.query(sql, args))[0]

    const total = (await row('SELECT COUNT(*) c FROM media')).c as number
    if (!total) {
      return {
        total: 0, photos: 0, videos: 0, favorites: 0,
        storageBytes: 0, years: [], yearMax: 0,
        busiestMonth: null, span: null, tagCount: 0, noteCount: 0,
      }
    }

    const byType = await this.mediaRepository.query(
      'SELECT media_type t, COUNT(*) c FROM media GROUP BY media_type',
    )
    const fav = (await row('SELECT COUNT(*) c FROM media WHERE is_favorite = 1')).c as number
    const storage = (await row('SELECT COALESCE(SUM(file_size), 0) s FROM media')).s as number
    const years = await this.mediaRepository.query(
      'SELECT year y, COUNT(*) c FROM media GROUP BY year ORDER BY y',
    )
    // 月度活跃：跨所有年份统计"几月最常有记录"
    const months = await this.mediaRepository.query(
      'SELECT month m, COUNT(*) c FROM media GROUP BY month ORDER BY c DESC, m',
    )
    const span = await this.mediaRepository.query(
      'SELECT MIN(year) minY, MAX(year) maxY FROM media',
    )
    const noteCount = (await row('SELECT COUNT(*) c FROM notes')).c as number

    // 标签去重数：必须走实体仓库（query() 返回的是 JSONB 二进制 Buffer，无法 JSON.parse）
    const noteRows = await this.mediaRepository.manager.find(Note, {
      select: { tags: true },
    })
    const tagSet = new Set<string>()
    for (const n of noteRows) {
      for (const t of n.tags || []) if (t) tagSet.add(String(t))
    }

    return {
      total,
      photos: Number(byType.find((r: any) => r.t === 'PHOTO')?.c || 0),
      videos: Number(byType.find((r: any) => r.t === 'VIDEO')?.c || 0),
      favorites: Number(fav),
      storageBytes: Number(storage),
      years: years.map((r: any) => ({ year: Number(r.y), count: Number(r.c) })),
      yearMax: Math.max(...years.map((r: any) => Number(r.c))),
      busiestMonth: months[0]
        ? { month: Number(months[0].m), count: Number(months[0].c) }
        : null,
      span: span[0] ? { from: Number(span[0].minY), to: Number(span[0].maxY) } : null,
      tagCount: tagSet.size,
      noteCount: Number(noteCount),
    }
  }

  async getMonths(year: number) {    const result = await this.mediaRepository
      .createQueryBuilder('m')
      .select('DISTINCT m.month', 'month')
      .addSelect('COUNT(*)', 'count')
      .where('m.year = :year', { year })
      .groupBy('m.month')
      .orderBy('m.month', 'ASC')
      .getRawMany()
    return result
  }

  async getDays(year: number, month: number) {
    const result = await this.mediaRepository
      .createQueryBuilder('m')
      .select('DISTINCT m.day', 'day')
      .addSelect('COUNT(*)', 'count')
      .where('m.year = :year AND m.month = :month', { year, month })
      .groupBy('m.day')
      .orderBy('m.day', 'ASC')
      .getRawMany()
    return result
  }

  async remove(id: string) {
    const media = await this.findOne(id)
    await this.mediaRepository.remove(media)

    for (const path of [media.originalPath, media.thumbnailPath]) {
      try {
        const fp = join(process.cwd(), path.replace(/^\/+/, '').replace(/\//g, '\\'))
        if (existsSync(fp)) unlinkSync(fp)
      } catch {}
    }

    return { message: '媒体已删除' }
  }
}
