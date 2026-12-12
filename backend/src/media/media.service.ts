import {
  Injectable,
  Inject,
  BadRequestException,
  ConflictException,
  NotFoundException,
  ForbiddenException,
  Logger,
} from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository, Brackets, In } from 'typeorm'
import { createWriteStream, mkdirSync, unlinkSync, copyFileSync, renameSync, readFileSync, existsSync } from 'fs'
import { extname, join } from 'path'
import { randomUUID, createHash } from 'crypto'
import sharp from 'sharp'
import exifr from 'exifr'
import ffmpeg, { ffprobe } from 'fluent-ffmpeg'

// 优先使用随安装包内置的 ffmpeg / ffprobe 可执行文件（免装系统依赖），缺失时自动回退系统 PATH
function configureBundledFfmpeg() {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const bundledFfmpeg: string | null = require('ffmpeg-static')
    const resolved = typeof bundledFfmpeg === 'string'
      ? bundledFfmpeg.replace('app.asar', 'app.asar.unpacked')
      : ''
    if (resolved && existsSync(resolved)) {
      ffmpeg.setFfmpegPath(resolved)
    }
  } catch {
    // 未安装 ffmpeg-static 时回退系统 PATH
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const bundledFfprobe: { path?: string } | null = require('ffprobe-static')
    const resolved = typeof bundledFfprobe?.path === 'string'
      ? bundledFfprobe.path.replace('app.asar', 'app.asar.unpacked')
      : ''
    if (resolved && existsSync(resolved)) {
      ffmpeg.setFfprobePath(resolved)
    }
  } catch {
    // 未安装 ffprobe-static 时回退系统 PATH
  }
}
configureBundledFfmpeg()
import { Media } from '@media/entities/media.entity'
import { Album } from '@albums/entities/album.entity'
import { AlbumMedia } from '@albums/entities/album-media.entity'
import { Note } from '@notes/entities/note.entity'
import { Person } from '../people/entities/person.entity'
import { MediaFace } from '../people/entities/media-face.entity'
import { QueryMediaDto } from '@media/dto/query-media.dto'
import { ExportMediaDto } from '@media/dto/export-media.dto'
import {
  UpdateMediaMetadataDto,
  BatchUpdateMediaMetadataDto,
} from '@media/dto/update-media-metadata.dto'
import { TaggingService } from '@media/tagging/tagging.service'
import { ConcurrencyLimit } from '@common/security/concurrency-limit'
import { buildZipBuffer, ZipEntryInput } from '@common/utils/zip-builder'
import {
  lookupChinaCity,
  normalizeCityKey,
  isChinaLocation,
  findNearestChinaCity,
} from '@common/utils/china-cities'
import { inferTakenAtFromFilename, parseLastModified } from '@common/utils/media-date'
import {
  ScopeUser,
  applyVisibility,
  visibilitySql,
  defaultVisibility,
  canMutate,
} from '@common/family-scope'
import { resolveDataDir } from '@common/utils/data-dir'

const uploadDir = () => join(resolveDataDir(), 'uploads')
const thumbDir = () => join(resolveDataDir(), 'thumbnails')
const THUMB_WIDTH = 400
// 多档缩略图长边宽度：200 小卡片 / 400 列表 / 800 灯箱 / 1600 详情高清
const THUMB_SIZES = [200, 400, 800, 1600]
const TRASH_RETENTION_DAYS = 30
const EXPORT_MAX_ITEMS = 500

function computeFileSha256(filePath: string): string {
  const hash = createHash('sha256')
  hash.update(readFileSync(filePath))
  return hash.digest('hex')
}

// recursive:true 本身幂等（目录已存在不报错），不要再前置 existsSync 判断：
// 「检查后创建」在多请求并发时会产生 TOCTOU 窗口（两个请求都判定不存在，第二个 mkdir 抛 EEXIST）。
function ensureDir(dir: string) {
  mkdirSync(dir, { recursive: true })
}

function isVideo(mimeType: string) {
  return mimeType.startsWith('video/')
}

function toStr(v: string | number) {
  return typeof v === 'number' ? String(v) : v
}

@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name)
  /** 上传并发限制：同时处理 2 个，最多排队 20 个 */
  private readonly uploadLimit = new ConcurrencyLimit(2, 20)

  constructor(
    @InjectRepository(Media)
    private mediaRepository: Repository<Media>,
    private readonly taggingService: TaggingService,
  ) {
    ensureDir(uploadDir())
    ensureDir(thumbDir())
  }

  async upload(
    file: Express.Multer.File,
    user: ScopeUser,
    options?: { force?: boolean; lastModified?: string | number },
  ) {
    // sharp/ffmpeg 是 CPU 密集操作，并发过高会阻塞事件循环。
    // 限制同时处理的数量，超出的排队，队列满则返回 429。
    return this.uploadLimit.run(() =>
      this.doUpload(file, user, Boolean(options?.force), options?.lastModified),
    )
  }

  private async doUpload(
    file: Express.Multer.File,
    user: ScopeUser,
    force = false,
    lastModified?: string | number,
  ) {
    const uploadedBy = user.sub
    const video = isVideo(file.mimetype)

    // 先计算 SHA-256 去重：命中同一可见范围内未删除的相同文件时立即拦截并清理临时文件
    const contentHash = computeFileSha256(file.path)
    if (!force) {
      const dupQb = this.mediaRepository
        .createQueryBuilder('m')
        .select(['m.id', 'm.filename'])
        .where('m.content_hash = :contentHash', { contentHash })
        .andWhere('m.deleted_at IS NULL')
      applyVisibility(dupQb, 'm', user)
      const dup = await dupQb.getOne()
      if (dup) {
        try { unlinkSync(file.path) } catch {}
        throw new ConflictException({
          code: 'DUPLICATE_MEDIA',
          message: `该文件已存在（${dup.filename}），已自动跳过`,
          existingId: dup.id,
          filename: dup.filename,
        })
      }
    }

    const ext = extname(file.originalname)
    const safeName = `${Date.now()}_${randomUUID().slice(0, 8)}${ext}`

    // First copy to temp so we can read EXIF/dimensions
    const tmpDir = join(uploadDir(), 'tmp')
    ensureDir(tmpDir)
    const tmpPath = join(tmpDir, safeName)
    copyFileSync(file.path, tmpPath)

    let width = 0
    let height = 0
    let duration: number | null = null
    let videoCreationTime: Date | null = null
    let gpsLat: number | null = null
    let gpsLon: number | null = null
    let exifData: Record<string, any> = {}
    let takenAt: Date | null = null

    // Get dimensions
    try {
      const meta = await sharp(tmpPath).metadata()
      width = meta.width || 0
      height = meta.height || 0
    } catch {
      // video or unsupported
    }

    // Video: get duration, creation_time & ISO6709 GPS via ffprobe
    if (video) {
      const probe = await new Promise<{
        duration: number
        creationTime: Date | null
        lat: number | null
        lon: number | null
      }>((resolve) => {
        ffprobe(tmpPath, (err, info) => {
          if (err) return resolve({ duration: 0, creationTime: null, lat: null, lon: null })
          const fmt: any = (info as any)?.format || {}
          const rawTag =
            fmt?.tags?.creation_time ||
            ((info as any)?.streams || []).find((s: any) => s?.tags?.creation_time)?.tags
              ?.creation_time
          const parsedTag = rawTag ? new Date(rawTag) : null
          const validTag =
            parsedTag && !Number.isNaN(parsedTag.getTime()) && parsedTag.getFullYear() >= 1970
              ? parsedTag
              : null

          const rawLoc = String(
            fmt?.tags?.['com.apple.quicktime.location.ISO6709'] ||
              fmt?.tags?.location ||
              fmt?.tags?.['location-eng'] ||
              '',
          )
          const locMatch = rawLoc.match(/^([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)/)
          const lat = locMatch ? Number(locMatch[1]) : null
          const lon = locMatch ? Number(locMatch[2]) : null

          resolve({
            duration: Math.round(fmt?.duration || 0),
            creationTime: validTag,
            lat: lat !== null && Number.isFinite(lat) ? lat : null,
            lon: lon !== null && Number.isFinite(lon) ? lon : null,
          })
        })
      })
      duration = probe.duration
      videoCreationTime = probe.creationTime
      gpsLat = probe.lat
      gpsLon = probe.lon
    }

    // 4 级拍摄日期兜底：EXIF -> 视频 creation_time -> 文件名/微信时间戳 -> 文件 lastModified -> 当前时间
    try {
      const parsed =
        (await exifr.parse(tmpPath, { pick: ['dateTimeOriginal', 'createDate', 'modifyDate'] })) ||
        {}
      exifData = parsed
      const rawExif = parsed.dateTimeOriginal || parsed.createDate || parsed.modifyDate
      if (rawExif) {
        const d = new Date(rawExif)
        if (!Number.isNaN(d.getTime()) && d.getFullYear() >= 1900) takenAt = d
      }
    } catch {
      // no exif
    }

    // 读取照片 EXIF GPS（自动处理南北纬/东西经符号），离线匹配中国城市点亮 3D 地图
    if (!video) {
      try {
        const gps = await exifr.gps(tmpPath)
        if (
          gps &&
          typeof gps.latitude === 'number' &&
          typeof gps.longitude === 'number' &&
          Number.isFinite(gps.latitude) &&
          Number.isFinite(gps.longitude)
        ) {
          gpsLat = gps.latitude
          gpsLon = gps.longitude
        }
      } catch {
        // no gps
      }
    }

    let initialLocation: Record<string, any> | null = null
    if (
      gpsLat !== null &&
      gpsLon !== null &&
      Math.abs(gpsLat) <= 90 &&
      Math.abs(gpsLon) <= 180 &&
      !(gpsLat === 0 && gpsLon === 0)
    ) {
      exifData = { ...exifData, latitude: gpsLat, longitude: gpsLon }
      const matchedCity = findNearestChinaCity(gpsLat, gpsLon, 150)
      initialLocation = matchedCity
        ? { city: matchedCity.name, country: '中国', lat: gpsLat, lon: gpsLon }
        : { lat: gpsLat, lon: gpsLon }
    }
    if (!takenAt && videoCreationTime) takenAt = videoCreationTime
    if (!takenAt) takenAt = inferTakenAtFromFilename(file.originalname)
    if (!takenAt) takenAt = parseLastModified(lastModified)
    if (!takenAt) takenAt = new Date()

    const year = takenAt.getFullYear()
    const month = String(takenAt.getMonth() + 1).padStart(2, '0')
    const day = String(takenAt.getDate()).padStart(2, '0')

    const relDir = join(`${year}`, month, day)
    const absDir = join(uploadDir(), toStr(year), toStr(month), toStr(day))
    ensureDir(absDir)

    const absPath = join(absDir, safeName)
    renameSync(tmpPath, absPath)

    // Generate thumbnail
    const thumbRelDir = join(`${year}`, month, day)
    const thumbAbsDir = join(thumbDir(), toStr(year), toStr(month), toStr(day))
    ensureDir(thumbAbsDir)
    const thumbName = safeName.replace(ext, '_thumb.jpg')
    const thumbAbsPath = join(thumbAbsDir, thumbName)

    // Generate multi-size thumbnails
    const thumbRelUrl = `/thumbnails/${thumbRelDir.replace(/\\/g, '/')}`
    const thumbnails: Record<string, string> = {}
    const generated: string[] = []

    try {
      if (video) {
        // 视频只抽一帧（400 档），多档帧意义不大
        await new Promise<void>((resolve) => {
          ffmpeg(absPath)
            .screenshots({ count: 1, size: `${THUMB_WIDTH}x?`, filename: thumbAbsPath })
            .on('end', () => resolve())
            .on('error', () => resolve())
        })
        thumbnails.s400 = `${thumbRelUrl}/${thumbName}`
      } else {
        for (const size of THUMB_SIZES) {
          const name = safeName.replace(ext, `_thumb_${size}.jpg`)
          const abs = join(thumbAbsDir, name)
          await sharp(absPath)
            .resize(size, null, { withoutEnlargement: true })
            .jpeg({ quality: 80 })
            .toFile(abs)
          generated.push(abs)
          thumbnails[`s${size}`] = `${thumbRelUrl}/${name}`
        }
      }
    } catch (err) {
      // 缩略图失败时清理已落盘的原图与临时文件，避免留下孤儿文件（库里还没有任何记录指向它们）
      for (const p of generated) { try { unlinkSync(p) } catch {} }
      try { unlinkSync(absPath) } catch {}
      try { unlinkSync(file.path) } catch {}
      try { unlinkSync(tmpPath) } catch {}
      throw err
    }

    const media = this.mediaRepository.create({
      filename: safeName,
      originalPath: `/uploads/${relDir.replace(/\\/g, '/')}/${safeName}`,
      thumbnailPath: thumbnails.s400 || `${thumbRelUrl}/${thumbName}`,
      thumbnails,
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
      ...(initialLocation ? { location: initialLocation } : {}),
      uploadedBy,
      contentHash,
      // 有组则组内共享，无组则仅自己可见
      familyId: user.familyId || undefined,
      visibility: defaultVisibility(user.familyId),
    })

    let saved: Media
    try {
      saved = await this.mediaRepository.save(media)
    } catch (err) {
      // 入库失败（如唯一约束冲突）时把已经落盘的文件一并清掉
      for (const p of generated) { try { unlinkSync(p) } catch {} }
      try { unlinkSync(absPath) } catch {}
      try { unlinkSync(thumbAbsPath) } catch {}
      try { unlinkSync(file.path) } catch {}
      try { unlinkSync(tmpPath) } catch {}
      throw err
    }

    // Cleanup multer temp file
    try { unlinkSync(file.path) } catch {}
    try { unlinkSync(tmpPath) } catch {}

    // 异步本地打标：不阻塞上传响应，失败由 worker 落 FAILED
    this.taggingService.enqueueTag(saved.id)

    return saved
  }

  /** 相册归属校验：管理员、公开相册、创建者本人及同家庭组成员可读。直接查表以避免与 AlbumsModule 循环依赖。 */
  private async assertAlbumAccess(albumId: string, user?: ScopeUser) {
    const album = await this.mediaRepository.manager.findOne(Album, {
      where: { id: albumId },
      select: { id: true, createdBy: true, isPublic: true, familyId: true },
    })
    if (!album) throw new NotFoundException('相册不存在')
    if (user?.role === 'ADMIN') return album
    const accessible =
      album.isPublic ||
      album.createdBy === user?.sub ||
      (!!user?.familyId && album.familyId === user.familyId)
    if (!accessible) {
      throw new ForbiddenException('无权访问此相册')
    }
    return album
  }

  async findAll(dto: QueryMediaDto, user?: ScopeUser) {
    // 拼 SQL 前先做归属校验
    if (dto.albumId) await this.assertAlbumAccess(dto.albumId, user)

    const qb = this.mediaRepository.createQueryBuilder('m').where('m.deleted_at IS NULL')
    switch (dto.sortBy) {
      case 'oldest':
        qb.orderBy('m.taken_at', 'ASC')
        break
      case 'name':
        qb.orderBy('m.filename', 'ASC')
        break
      case 'newest':
      default:
        qb.orderBy('m.taken_at', 'DESC')
    }

    if (user) applyVisibility(qb, 'm', user)

    if (dto.year) qb.andWhere('m.year = :year', { year: dto.year })
    if (dto.month) qb.andWhere('m.month = :month', { month: dto.month })
    if (dto.day) qb.andWhere('m.day = :day', { day: dto.day })
    if (dto.albumId) {
      qb.innerJoin(AlbumMedia, 'am', 'am.media_id = m.id AND am.album_id = :albumId', {
        albumId: dto.albumId,
      })
    }
    if (dto.personId) {
      qb.innerJoin(MediaFace, 'mf', 'mf.media_id = m.id AND mf.person_id = :personId', {
        personId: dto.personId,
      })
    }
    if (dto.mediaType) qb.andWhere('m.media_type = :mediaType', { mediaType: dto.mediaType })
    if (dto.favorite) qb.andWhere('m.is_favorite = 1')
    if (dto.startDate) qb.andWhere('m.taken_at >= :start', { start: dto.startDate })
    if (dto.endDate) qb.andWhere('m.taken_at <= :end', { end: dto.endDate })
    if (dto.sceneCategory) qb.andWhere('m.scene_category = :sceneCategory', { sceneCategory: dto.sceneCategory })
    if (dto.emotionalTone) qb.andWhere('m.emotional_tone = :emotionalTone', { emotionalTone: dto.emotionalTone })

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

    // AI 标签 / 地点：jsonb 列 LIKE 不可靠，同人工 tag 的做法——JS 侧筛出 id 再 IN
    if (dto.aiTag?.trim() || dto.place?.trim()) {
      const aiRows = await this.mediaRepository.find({
        select: { id: true, aiTags: true, location: true },
      })
      let ids = aiRows.map((m) => m.id)

      if (dto.aiTag?.trim()) {
        const tag = dto.aiTag.trim()
        ids = aiRows.filter((m) => (m.aiTags || []).includes(tag)).map((m) => m.id)
      }

      if (dto.place?.trim()) {
        const kw = dto.place.trim().toLowerCase()
        const normKw = normalizeCityKey(dto.place)
        const current = new Set(ids)
        ids = aiRows
          .filter((m) => {
            const loc = m.location || {}
            const cityStr = String(loc.city || '')
            const countryStr = String(loc.country || '')
            const matchedCity =
              cityStr.toLowerCase().includes(kw) ||
              (normKw && normalizeCityKey(cityStr) === normKw)
            const matchedCountry = countryStr.toLowerCase().includes(kw)
            return current.has(m.id) && (matchedCity || matchedCountry)
          })
          .map((m) => m.id)
      }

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

  // 随机取 n 张照片作为首页轮播池（只取照片，视频的截图帧不适合做封面轮播）。
  // ORDER BY RANDOM() 会全表扫描 + 排序，本项目规模（万级以内）毫秒级即可完成；
  // 若将来数据量到十万级，需改为「先随机定位 id 再 IN 查询」的写法。
  async randomPick(n: number, user?: ScopeUser) {
    const limit = Math.min(Math.max(Number(n) || 20, 1), 50)
    const qb = this.mediaRepository
      .createQueryBuilder('m')
      .where('m.deleted_at IS NULL')
      .andWhere('m.thumbnail_path IS NOT NULL')
      .andWhere("m.media_type = 'PHOTO'")
    if (user) applyVisibility(qb, 'm', user)
    return qb.orderBy('RANDOM()').take(limit).getMany()
  }

  // 收藏/取消收藏：切换布尔值并返回最新状态
  // 注意：不要写成「findOne -> 取反 -> save」。那样在并发（双击、批量收藏、重试）时
  // 两个请求会读到同一个旧值，各自取反后写回，导致丢更新。
  // 这里用单条 SQL 在数据库侧原子翻转，读和写在同一条语句内完成，不存在窗口。
  /** 收藏操作前校验：存在 + 可修改 */
  private async assertMutable(id: string, user?: ScopeUser) {
    const media = await this.mediaRepository.findOne({
      where: { id },
      select: { id: true, uploadedBy: true },
    })
    if (!media) throw new NotFoundException('媒体不存在')
    if (user && !canMutate(user, media.uploadedBy)) {
      throw new ForbiddenException('无权修改该媒体')
    }
    return media
  }

  async toggleFavorite(id: string, user?: ScopeUser) {
    await this.assertMutable(id, user)

    const res = await this.mediaRepository
      .createQueryBuilder()
      .update(Media)
      .set({ isFavorite: () => 'CASE WHEN is_favorite = 1 THEN 0 ELSE 1 END' })
      .where('id = :id', { id })
      .execute()

    if (!res.affected) throw new NotFoundException('媒体不存在')

    const media = await this.mediaRepository.findOne({
      where: { id },
      select: { id: true, isFavorite: true },
    })
    return { id: media!.id, isFavorite: media!.isFavorite }
  }

  // 显式设置收藏状态（幂等）。批量场景优先用这个而不是 toggle，
  // 这样即便同一请求被重试，结果也不会反转。
  async setFavorite(id: string, isFavorite: boolean, user?: ScopeUser) {
    await this.assertMutable(id, user)

    const res = await this.mediaRepository
      .createQueryBuilder()
      .update(Media)
      .set({ isFavorite })
      .where('id = :id', { id })
      .execute()

    if (!res.affected) throw new NotFoundException('媒体不存在')
    return { id, isFavorite }
  }

  /** 手动重试本地 AI 打标（权限校验在 TaggingService 内完成） */
  retag(id: string, user?: ScopeUser) {
    return this.taggingService.retag(id, user)
  }

  async findOne(id: string, user?: ScopeUser) {
    const qb = this.mediaRepository
      .createQueryBuilder('m')
      .where('m.id = :id', { id })
      .andWhere('m.deleted_at IS NULL')
    if (user) applyVisibility(qb, 'm', user)
    const media = await qb.getOne()
    // 不可见时同样返回 404，避免暴露资源是否存在
    if (!media) throw new NotFoundException('媒体不存在')
    return media
  }

  async getTimeline(user?: ScopeUser) {
    const qb = this.mediaRepository
      .createQueryBuilder('m')
      .select('DISTINCT m.year', 'year')
      .addSelect('COUNT(*)', 'count')
      .where('m.deleted_at IS NULL')
      .groupBy('m.year')
      .orderBy('m.year', 'DESC')
    if (user) applyVisibility(qb, 'm', user)
    return qb.getRawMany()
  }

  async getYears(user?: ScopeUser) {
    const qb = this.mediaRepository
      .createQueryBuilder('m')
      .select('DISTINCT m.year', 'year')
      .where('m.deleted_at IS NULL')
      .orderBy('m.year', 'DESC')
    if (user) applyVisibility(qb, 'm', user)
    const result = await qb.getRawMany()
    return result.map((r: any) => r.year)
  }

  // 历史上的今天：与今天同月日的往年媒体（不含当年），按年份倒序
  async getOnThisDay(user?: ScopeUser) {
    const now = new Date()
    const md = `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    const qb = this.mediaRepository
      .createQueryBuilder('m')
      .where('m.deleted_at IS NULL')
      .andWhere(`strftime('%m-%d', m.taken_at) = :md`, { md })
      .andWhere('m.year <> :year', { year: now.getFullYear() })
      .orderBy('m.taken_at', 'DESC')
    if (user) applyVisibility(qb, 'm', user)
    return qb.getMany()
  }

  // 统计洞察：总量、类型、收藏、存储、年度分布、月度活跃、标签数、时间跨度
  async getStats(user?: ScopeUser) {
    const vis = user ? visibilitySql(user) : { sql: '1=1', params: [] }
    const activeSql = `(${vis.sql}) AND deleted_at IS NULL`
    const row = async (sql: string, ...extra: any[]) =>
      (await this.mediaRepository.query(sql, [...vis.params, ...extra]))[0]

    const total = (await row(`SELECT COUNT(*) c FROM media WHERE ${activeSql}`)).c as number
    if (!total) {
      return {
        total: 0, photos: 0, videos: 0, favorites: 0,
        storageBytes: 0, years: [], yearMax: 0,
        busiestMonth: null, span: null, tagCount: 0, noteCount: 0,
        aiTags: [], sceneCategories: [], emotionalTones: [],
      }
    }

    const byType = await this.mediaRepository.query(
      `SELECT media_type t, COUNT(*) c FROM media WHERE ${activeSql} GROUP BY media_type`,
      vis.params,
    )
    const fav = (await row(`SELECT COUNT(*) c FROM media WHERE ${activeSql} AND is_favorite = 1`)).c as number
    const storage = (await row(`SELECT COALESCE(SUM(file_size), 0) s FROM media WHERE ${activeSql}`)).s as number
    const years = await this.mediaRepository.query(
      `SELECT year y, COUNT(*) c FROM media WHERE ${activeSql} GROUP BY year ORDER BY y`,
      vis.params,
    )
    // 月度活跃：跨所有年份统计"几月最常有记录"
    const months = await this.mediaRepository.query(
      `SELECT month m, COUNT(*) c FROM media WHERE ${activeSql} GROUP BY month ORDER BY c DESC, m`,
      vis.params,
    )
    const span = await this.mediaRepository.query(
      `SELECT MIN(year) minY, MAX(year) maxY FROM media WHERE ${activeSql}`,
      vis.params,
    )
    // 笔记统计同样限定在可见且未删除媒体内
    const noteCount = (
      await this.mediaRepository.query(
        `SELECT COUNT(*) c FROM notes WHERE media_id IN (SELECT id FROM media WHERE ${activeSql})`,
        vis.params,
      )
    )[0].c as number

    // 标签去重数：必须走实体仓库（query() 返回的是 JSONB 二进制 Buffer，无法 JSON.parse）
    const visibleIds: string[] = (
      await this.mediaRepository.query(`SELECT id FROM media WHERE ${activeSql}`, vis.params)
    ).map((r: any) => r.id)
    const noteRows = visibleIds.length
      ? await this.mediaRepository.manager.find(Note, {
          where: { mediaId: In(visibleIds) },
          select: { tags: true },
        })
      : []
    const tagSet = new Set<string>()
    for (const n of noteRows) {
      for (const t of n.tags || []) if (t) tagSet.add(String(t))
    }

    // AI 主题聚合：本地视觉模型打的标签/场景/情绪，同样限定在可见媒体内
    const aiRows = visibleIds.length
      ? await this.mediaRepository.manager.find(Media, {
          where: { id: In(visibleIds) },
          select: { aiTags: true, sceneCategory: true, emotionalTone: true },
        })
      : []
    const aiTagCount = new Map<string, number>()
    const sceneCount = new Map<string, number>()
    const toneCount = new Map<string, number>()
    for (const m of aiRows) {
      for (const t of m.aiTags || []) {
        if (t) aiTagCount.set(String(t), (aiTagCount.get(String(t)) || 0) + 1)
      }
      if (m.sceneCategory) {
        sceneCount.set(m.sceneCategory, (sceneCount.get(m.sceneCategory) || 0) + 1)
      }
      if (m.emotionalTone) {
        toneCount.set(m.emotionalTone, (toneCount.get(m.emotionalTone) || 0) + 1)
      }
    }
    const toTopN = (map: Map<string, number>, n: number) =>
      [...map.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, n)
        .map(([name, count]) => ({ name, count: Number(count) }))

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
      aiTags: toTopN(aiTagCount, 12),
      sceneCategories: toTopN(sceneCount, 8),
      emotionalTones: toTopN(toneCount, 6),
    }
  }

  async getMonths(year: number, user?: ScopeUser) {
    const qb = this.mediaRepository
      .createQueryBuilder('m')
      .select('DISTINCT m.month', 'month')
      .addSelect('COUNT(*)', 'count')
      .where('m.deleted_at IS NULL')
      .andWhere('m.year = :year', { year })
      .groupBy('m.month')
      .orderBy('m.month', 'ASC')
    if (user) applyVisibility(qb, 'm', user)
    return qb.getRawMany()
  }

  async getDays(year: number, month: number, user?: ScopeUser) {
    const qb = this.mediaRepository
      .createQueryBuilder('m')
      .select('DISTINCT m.day', 'day')
      .addSelect('COUNT(*)', 'count')
      .where('m.deleted_at IS NULL')
      .andWhere('m.year = :year AND m.month = :month', { year, month })
      .groupBy('m.day')
      .orderBy('m.day', 'ASC')
    if (user) applyVisibility(qb, 'm', user)
    return qb.getRawMany()
  }

  private unlinkMediaFiles(media: Pick<Media, 'originalPath' | 'thumbnailPath' | 'thumbnails'>) {
    const paths = [media.originalPath, media.thumbnailPath].filter(Boolean)
    if (media.thumbnails && typeof media.thumbnails === 'object') {
      paths.push(...Object.values(media.thumbnails))
    }
    for (const p of [...new Set(paths)]) {
      try {
        const fp = join(resolveDataDir(), ...p.replace(/^\/+/, '').split('/'))
        unlinkSync(fp)
      } catch (e: any) {
        if (e?.code !== 'ENOENT') {
          this.logger.warn(`删除媒体文件失败 ${p}: ${e?.message}`)
        }
      }
    }
  }

  /** 软删除：移入回收站保留 30 天，不立即删磁盘文件 */
  async remove(id: string, user?: ScopeUser) {
    const media = await this.mediaRepository.findOne({
      where: { id },
      select: { id: true, uploadedBy: true, deletedAt: true },
    })
    if (!media) return { message: '已移入回收站', softDeleted: true, retentionDays: TRASH_RETENTION_DAYS }

    if (user && !canMutate(user, media.uploadedBy)) {
      throw new ForbiddenException('无权删除该媒体')
    }
    if (media.deletedAt) {
      return { message: '已在回收站中', softDeleted: true, retentionDays: TRASH_RETENTION_DAYS }
    }

    await this.mediaRepository.update({ id: media.id }, { deletedAt: new Date() })
    return { message: '已移入回收站，30 天内可恢复', softDeleted: true, retentionDays: TRASH_RETENTION_DAYS }
  }

  /** 查询回收站列表（普通成员仅看自己上传的已删除项，管理员可看全部） */
  async findTrash(user: ScopeUser, page = 1, limit = 50) {
    const qb = this.mediaRepository
      .createQueryBuilder('m')
      .where('m.deleted_at IS NOT NULL')
      .orderBy('m.deleted_at', 'DESC')
    if (user.role !== 'ADMIN') {
      qb.andWhere('m.uploaded_by = :uid', { uid: user.sub })
    }
    qb.skip((Math.max(1, page) - 1) * limit).take(Math.min(200, Math.max(1, limit)))
    const [rows, total] = await qb.getManyAndCount()
    const now = Date.now()
    const msPerDay = 24 * 60 * 60 * 1000
    const items = rows.map((m) => {
      const elapsed = m.deletedAt ? Math.floor((now - new Date(m.deletedAt).getTime()) / msPerDay) : 0
      return { ...m, daysLeft: Math.max(0, TRASH_RETENTION_DAYS - elapsed) }
    })
    return { items, total, page, limit, retentionDays: TRASH_RETENTION_DAYS }
  }

  /** 从回收站恢复媒体 */
  async restore(id: string, user?: ScopeUser) {
    const media = await this.mediaRepository.findOne({
      where: { id },
      select: { id: true, uploadedBy: true, deletedAt: true },
    })
    if (!media) throw new NotFoundException('媒体不存在')
    if (user && !canMutate(user, media.uploadedBy)) {
      throw new ForbiddenException('无权恢复该媒体')
    }
    await this.mediaRepository.update({ id: media.id }, { deletedAt: null })
    return { id: media.id, restored: true }
  }

  /** 彻底删除（删库 + 清磁盘文件，不可恢复） */
  async removePermanent(id: string, user?: ScopeUser) {
    const media = await this.mediaRepository.findOne({
      where: { id },
      select: { id: true, originalPath: true, thumbnailPath: true, thumbnails: true, uploadedBy: true },
    })
    if (!media) return { message: '媒体已彻底删除' }

    if (user && !canMutate(user, media.uploadedBy)) {
      throw new ForbiddenException('无权删除该媒体')
    }

    const res = await this.mediaRepository.delete({ id: media.id })
    if (!res.affected) return { message: '媒体已彻底删除' }
    this.unlinkMediaFiles(media)
    return { message: '媒体已彻底删除' }
  }

  /** 清空回收站 */
  async emptyTrash(user: ScopeUser) {
    const qb = this.mediaRepository
      .createQueryBuilder('m')
      .select(['m.id', 'm.originalPath', 'm.thumbnailPath', 'm.thumbnails'])
      .where('m.deleted_at IS NOT NULL')
    if (user.role !== 'ADMIN') {
      qb.andWhere('m.uploaded_by = :uid', { uid: user.sub })
    }
    const items = await qb.getMany()
    if (!items.length) return { deleted: 0 }

    const ids = items.map((m) => m.id)
    await this.mediaRepository.delete({ id: In(ids) })
    for (const m of items) this.unlinkMediaFiles(m)
    return { deleted: items.length }
  }

  /** 打包导出 ZIP：按 YYYY/MM/文件名 组织原图，附带 stories.md 与 metadata.json */
  async exportZip(dto: ExportMediaDto, user: ScopeUser): Promise<{ filename: string; buffer: Buffer; count: number }> {
    let albumName = ''
    if (dto.albumId) {
      const album = await this.assertAlbumAccess(dto.albumId, user)
      const fullAlbum = await this.mediaRepository.manager.findOne(Album, {
        where: { id: album.id },
        select: { name: true },
      })
      albumName = fullAlbum?.name || ''
    }

    const qb = this.mediaRepository
      .createQueryBuilder('m')
      .where('m.deleted_at IS NULL')
      .orderBy('m.taken_at', 'DESC')
      .take(EXPORT_MAX_ITEMS)
    applyVisibility(qb, 'm', user)

    if (dto.albumId) {
      qb.innerJoin(AlbumMedia, 'am', 'am.media_id = m.id AND am.album_id = :albumId', {
        albumId: dto.albumId,
      })
    }
    if (dto.personId) {
      qb.innerJoin(MediaFace, 'mf', 'mf.media_id = m.id AND mf.person_id = :personId', {
        personId: dto.personId,
      })
    }
    if (dto.mediaIds?.length) {
      qb.andWhere('m.id IN (:...mediaIds)', { mediaIds: dto.mediaIds })
    }

    const medias = await qb.getMany()
    if (!medias.length) {
      throw new BadRequestException('没有可导出的回忆文件')
    }

    const notes = await this.mediaRepository.manager.find(Note, {
      where: { mediaId: In(medias.map((m) => m.id)) },
    })
    const noteMap = new Map(notes.map((n) => [n.mediaId, n]))

    const entries: ZipEntryInput[] = []
    const usedNames = new Set<string>()
    const manifest: Array<Record<string, any>> = []
    const storyLines: string[] = [
      `# ${albumName ? `相册「${albumName}」回忆导出` : '家庭回忆录导出'}`,
      '',
      `> 导出时间：${new Date().toISOString().slice(0, 10)} · 共 ${medias.length} 条回忆`,
      '',
    ]

    for (const m of medias) {
      const y = String(m.year || new Date(m.takenAt).getFullYear())
      const mo = String(m.month || new Date(m.takenAt).getMonth() + 1).padStart(2, '0')
      const baseName = m.filename.replace(/[<>:"/\\|?*]/g, '_')
      let entryPath = `${y}/${mo}/${baseName}`
      let dupIdx = 1
      while (usedNames.has(entryPath)) {
        const ext = extname(baseName)
        const stem = ext ? baseName.slice(0, -ext.length) : baseName
        entryPath = `${y}/${mo}/${stem}_${dupIdx++}${ext}`
      }
      usedNames.add(entryPath)

      const abs = join(resolveDataDir(), ...m.originalPath.replace(/^\/+/, '').split('/'))
      if (existsSync(abs)) {
        entries.push({
          name: entryPath,
          data: readFileSync(abs),
          mtime: m.takenAt ? new Date(m.takenAt) : new Date(),
        })
      }

      const note = noteMap.get(m.id)
      manifest.push({
        id: m.id,
        file: entryPath,
        mediaType: m.mediaType,
        takenAt: m.takenAt,
        isFavorite: m.isFavorite,
        aiTags: m.aiTags || [],
        sceneSummary: m.sceneSummary || null,
        location: m.location || null,
        note: note ? { content: note.content, mood: note.mood, tags: note.tags || [] } : null,
      })

      if (note?.content) {
        const d = m.takenAt ? new Date(m.takenAt).toISOString().slice(0, 10) : ''
        storyLines.push(`## ${d} · ${baseName}${note.mood ? ` ${note.mood}` : ''}`)
        if (note.tags?.length) storyLines.push(`标签：${note.tags.map((t) => `#${t}`).join(' ')}`)
        storyLines.push('', note.content, '', '---', '')
      }
    }

    entries.push({
      name: 'stories.md',
      data: Buffer.from(storyLines.join('\n'), 'utf8'),
    })
    entries.push({
      name: 'metadata.json',
      data: Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'),
    })

    const dateTag = new Date().toISOString().slice(0, 10)
    const filename = `memoir-${albumName ? 'album-' : ''}${dateTag}.zip`
    return { filename, buffer: buildZipBuffer(entries), count: medias.length }
  }

  /** 年度回忆报告聚合：按年份生成画报统计、高频标签、精选故事与九宫格高光 */
  async getYearReview(requestedYear?: number, user?: ScopeUser) {
    const yearsQb = this.mediaRepository
      .createQueryBuilder('m')
      .select('DISTINCT m.year', 'year')
      .where('m.deleted_at IS NULL')
      .orderBy('m.year', 'DESC')
    if (user) applyVisibility(yearsQb, 'm', user)
    const yearRows = await yearsQb.getRawMany()
    const availableYears = yearRows
      .map((r) => Number(r.year))
      .filter((y) => Number.isFinite(y) && y > 0)

    const targetYear =
      requestedYear && Number.isFinite(requestedYear) && requestedYear > 1900
        ? requestedYear
        : availableYears[0] || new Date().getFullYear()

    const mediaQb = this.mediaRepository
      .createQueryBuilder('m')
      .where('m.deleted_at IS NULL')
      .andWhere('m.year = :year', { year: targetYear })
      .orderBy('m.is_favorite', 'DESC')
      .addOrderBy('m.taken_at', 'DESC')
    if (user) applyVisibility(mediaQb, 'm', user)
    const medias = await mediaQb.getMany()

    const photos = medias.filter((m) => m.mediaType === 'PHOTO').length
    const videos = medias.filter((m) => m.mediaType === 'VIDEO').length
    const favorites = medias.filter((m) => m.isFavorite).length
    const totalBytes = medias.reduce((sum, m) => sum + (Number(m.fileSize) || 0), 0)

    const monthMap = new Map<number, number>()
    const daySet = new Set<string>()
    const tagMap = new Map<string, number>()
    const sceneMap = new Map<string, number>()
    const placeMap = new Map<string, number>()

    for (const m of medias) {
      if (m.month >= 1 && m.month <= 12) {
        monthMap.set(m.month, (monthMap.get(m.month) || 0) + 1)
      }
      if (m.year && m.month && m.day) {
        daySet.add(`${m.year}-${m.month}-${m.day}`)
      }
      for (const t of m.aiTags || []) {
        const clean = String(t).trim()
        if (clean) tagMap.set(clean, (tagMap.get(clean) || 0) + 1)
      }
      if (m.sceneCategory) {
        sceneMap.set(m.sceneCategory, (sceneMap.get(m.sceneCategory) || 0) + 1)
      }
      const place = m.location?.city || m.location?.country
      if (place) {
        placeMap.set(place, (placeMap.get(place) || 0) + 1)
      }
    }

    const monthlyCounts = Array.from({ length: 12 }, (_, i) => ({
      month: i + 1,
      count: monthMap.get(i + 1) || 0,
    }))
    let busiestMonth: { month: number; count: number } | null = null
    for (const item of monthlyCounts) {
      if (item.count > 0 && (!busiestMonth || item.count > busiestMonth.count)) {
        busiestMonth = item
      }
    }

    const topAiTags = [...tagMap.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
      .slice(0, 8)

    const topScenes = [...sceneMap.entries()]
      .map(([scene, count]) => ({ scene, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5)

    const topPlaces = [...placeMap.entries()]
      .map(([place, count]) => ({ place, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6)

    const mediaMap = new Map(medias.map((m) => [m.id, m]))
    let stories: Array<{
      id: string
      mediaId: string
      content: string
      mood: string | null
      tags: string[]
      createdAt: Date
      media: Media
    }> = []

    if (medias.length) {
      const notes = await this.mediaRepository.manager.find(Note, {
        where: { mediaId: In(medias.map((m) => m.id)) },
        order: { createdAt: 'DESC' },
      })
      stories = notes
        .filter((n) => n.content && n.content.trim().length > 0 && mediaMap.has(n.mediaId))
        .slice(0, 6)
        .map((n) => ({
          id: n.id,
          mediaId: n.mediaId,
          content: n.content,
          mood: n.mood || null,
          tags: n.tags || [],
          createdAt: n.createdAt,
          media: mediaMap.get(n.mediaId)!,
        }))
    }

    // 九宫格精选：优先收藏照片，再按时间倒序补齐至最多 9 张
    const imageMedias = medias.filter((m) => m.mediaType === 'PHOTO')
    const pool = imageMedias.length >= 9 ? imageMedias : medias
    const highlights = pool.slice(0, 9)

    return {
      year: targetYear,
      availableYears,
      summary: {
        total: medias.length,
        photos,
        videos,
        favorites,
        activeDays: daySet.size,
        storyCount: stories.length,
        totalBytes,
      },
      busiestMonth,
      monthlyCounts,
      topAiTags,
      topScenes,
      topPlaces,
      stories,
      highlights,
    }
  }

  /** 全局快速检索（Cmd+K / Ctrl+K）：跨照片、相册、故事、地点聚合前 5 条 */
  async quickSearch(rawQuery: string, user?: ScopeUser) {
    const q = String(rawQuery || '').trim()
    if (!q) {
      return { query: '', media: [], albums: [], stories: [], places: [] }
    }
    const lower = q.toLowerCase()

    // 1. 可见的未删除媒体（family 规模下一次性扫描过滤，避免 SQLite JSONB LIKE 不可靠）
    const mediaQb = this.mediaRepository
      .createQueryBuilder('m')
      .select([
        'm.id',
        'm.filename',
        'm.thumbnailPath',
        'm.thumbnails',
        'm.mediaType',
        'm.takenAt',
        'm.sceneSummary',
        'm.aiTags',
        'm.location',
      ])
      .where('m.deleted_at IS NULL')
      .orderBy('m.taken_at', 'DESC')
    if (user) applyVisibility(mediaQb, 'm', user)
    const allMedia = await mediaQb.getMany()

    const matchedMedia: Array<Record<string, any>> = []
    const placeCounts = new Map<string, { city: string; country: string; label: string; count: number }>()

    for (const m of allMedia) {
      const loc = m.location || {}
      const city = String(loc.city || '').trim()
      const country = String(loc.country || '').trim()
      const placeLabel = city || country

      if (placeLabel && (city.toLowerCase().includes(lower) || country.toLowerCase().includes(lower))) {
        const key = `${country}|${city}`.toLowerCase()
        const existing = placeCounts.get(key)
        if (existing) {
          existing.count += 1
        } else {
          placeCounts.set(key, { city, country, label: placeLabel, count: 1 })
        }
      }

      if (matchedMedia.length < 5) {
        const hay = [
          m.filename,
          m.sceneSummary || '',
          ...(m.aiTags || []),
          city,
          country,
        ]
          .join(' ')
          .toLowerCase()
        if (hay.includes(lower)) {
          matchedMedia.push({
            id: m.id,
            filename: m.filename,
            thumbnailPath: m.thumbnailPath,
            thumbnails: m.thumbnails,
            mediaType: m.mediaType,
            takenAt: m.takenAt,
            sceneSummary: m.sceneSummary,
          })
        }
      }
    }

    // 2. 相册检索
    const albumQb = this.mediaRepository.manager
      .createQueryBuilder(Album, 'a')
      .orderBy('a.updated_at', 'DESC')
    if (user && user.role !== 'ADMIN') {
      albumQb.where(
        new Brackets((w) => {
          w.where('a.is_public = 1').orWhere('a.created_by = :uid', { uid: user.sub })
          if (user.familyId) {
            w.orWhere('a.family_id = :fid', { fid: user.familyId })
          }
        }),
      )
    }
    const allAlbums = await albumQb.getMany()
    const matchedAlbums = allAlbums
      .filter(
        (a) =>
          (a.name || '').toLowerCase().includes(lower) ||
          (a.description || '').toLowerCase().includes(lower),
      )
      .slice(0, 5)
      .map((a) => ({
        id: a.id,
        name: a.name,
        description: a.description,
      }))

    // 3. 故事/备注检索（仅限可见且未删除的媒体）
    const visibleIds = new Set(allMedia.map((m) => m.id))
    const mediaLookup = new Map(allMedia.map((m) => [m.id, m]))
    let matchedStories: Array<Record<string, any>> = []
    if (visibleIds.size > 0) {
      const notes = await this.mediaRepository.manager.find(Note, {
        order: { createdAt: 'DESC' },
      })
      matchedStories = notes
        .filter((n) => {
          if (!visibleIds.has(n.mediaId)) return false
          const hay = [n.content || '', ...(n.tags || []), n.mood || ''].join(' ').toLowerCase()
          return hay.includes(lower)
        })
        .slice(0, 5)
        .map((n) => {
          const m = mediaLookup.get(n.mediaId)
          return {
            id: n.id,
            mediaId: n.mediaId,
            content: n.content,
            mood: n.mood,
            tags: n.tags || [],
            takenAt: m?.takenAt || n.createdAt,
            thumbnailPath: m?.thumbnails?.s400 || m?.thumbnailPath || '',
          }
        })
    }

    const places = [...placeCounts.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, 5)

    // 4. 人物检索（按已命名家人模糊匹配）
    let matchedPeople: Array<{ id: string; name: string }> = []
    if (this.mediaRepository.manager.connection.hasMetadata(Person)) {
      const pQb = this.mediaRepository.manager
        .createQueryBuilder(Person, 'p')
        .where('p.is_hidden = 0')
        .andWhere("p.name != ''")
      if (user && user.role !== 'ADMIN') {
        if (user.familyId) {
          pQb.andWhere('(p.family_id = :fid OR (p.family_id IS NULL AND p.owner_id = :uid))', {
            fid: user.familyId,
            uid: user.sub,
          })
        } else {
          pQb.andWhere('p.family_id IS NULL AND p.owner_id = :uid', { uid: user.sub })
        }
      }
      const allPeople = await pQb.getMany()
      matchedPeople = allPeople
        .filter((p) => p.name.toLowerCase().includes(lower))
        .slice(0, 5)
        .map((p) => ({ id: p.id, name: p.name }))
    }

    return {
      query: q,
      media: matchedMedia,
      albums: matchedAlbums,
      stories: matchedStories,
      places,
      people: matchedPeople,
    }
  }

  private buildMetadataPatch(
    dto: UpdateMediaMetadataDto,
    existingLocation?: Record<string, any> | null,
  ): Partial<Media> {
    const patch: Partial<Media> = {}

    if (dto.takenAt !== undefined) {
      const parsed = new Date(dto.takenAt)
      if (Number.isNaN(parsed.getTime()) || parsed.getFullYear() < 1900) {
        throw new BadRequestException('拍摄日期格式无效')
      }
      patch.takenAt = parsed
      patch.year = parsed.getFullYear()
      patch.month = parsed.getMonth() + 1
      patch.day = parsed.getDate()
    }

    if (dto.clearLocation) {
      patch.location = null
    } else if (
      dto.city !== undefined ||
      dto.country !== undefined ||
      dto.lat !== undefined ||
      dto.lon !== undefined
    ) {
      const prev = existingLocation || {}
      const rawCity = dto.city !== undefined ? dto.city.trim() : String(prev.city || '').trim()
      const rawCountry =
        dto.country !== undefined ? dto.country.trim() : String(prev.country || '').trim()

      if (!rawCity && !rawCountry && dto.lat === undefined && dto.lon === undefined) {
        patch.location = null
      } else {
        const matched = lookupChinaCity(rawCity)
        const city = matched ? matched.name : rawCity || undefined
        const country = rawCountry || (matched ? '中国' : undefined)
        const sameCity =
          city && prev.city && normalizeCityKey(city) === normalizeCityKey(String(prev.city))
        const lat =
          dto.lat !== undefined
            ? dto.lat
            : matched
              ? matched.lat
              : sameCity && typeof prev.lat === 'number'
                ? prev.lat
                : undefined
        const lon =
          dto.lon !== undefined
            ? dto.lon
            : matched
              ? matched.lon
              : sameCity && typeof prev.lon === 'number'
                ? prev.lon
                : undefined

        patch.location = {
          ...(city ? { city } : {}),
          ...(country ? { country } : {}),
          ...(typeof lat === 'number' ? { lat } : {}),
          ...(typeof lon === 'number' ? { lon } : {}),
        }
      }
    }

    return patch
  }

  /** 单张补录/修正拍摄日期与地点 */
  async updateMetadata(id: string, dto: UpdateMediaMetadataDto, user: ScopeUser) {
    const media = await this.mediaRepository.findOne({ where: { id } })
    if (!media || media.deletedAt) throw new NotFoundException('媒体不存在')
    if (!canMutate(user, media.uploadedBy)) throw new ForbiddenException('无权修改该回忆信息')

    const patch = this.buildMetadataPatch(dto, media.location)
    if (!Object.keys(patch).length) return media

    await this.mediaRepository.update({ id }, patch)
    return this.mediaRepository.findOne({ where: { id } })
  }

  /** 批量补录/修正拍摄日期与地点 */
  async batchUpdateMetadata(dto: BatchUpdateMediaMetadataDto, user: ScopeUser) {
    const uniqueIds = [...new Set(dto.mediaIds || [])]
    if (!uniqueIds.length) throw new BadRequestException('请选择至少一条回忆')

    const rows = await this.mediaRepository.find({
      where: { id: In(uniqueIds) },
    })
    const activeRows = rows.filter((m) => !m.deletedAt)
    const permitted = activeRows.filter((m) => canMutate(user, m.uploadedBy))
    if (!permitted.length) {
      throw new ForbiddenException('没有可修改权限的回忆')
    }

    const updatedIds: string[] = []
    for (const item of permitted) {
      const patch = this.buildMetadataPatch(dto, item.location)
      if (!Object.keys(patch).length) continue
      await this.mediaRepository.update({ id: item.id }, patch)
      updatedIds.push(item.id)
    }

    return {
      updatedCount: updatedIds.length,
      skippedCount: uniqueIds.length - updatedIds.length,
      updatedIds,
    }
  }

  /** 家庭足迹聚合：按城市/国家统计带地点信息的回忆，附坐标、封面、照片/视频数与省份 */
  async getPlaces(user?: ScopeUser) {
    const qb = this.mediaRepository
      .createQueryBuilder('m')
      .select([
        'm.id',
        'm.mediaType',
        'm.thumbnailPath',
        'm.thumbnails',
        'm.takenAt',
        'm.location',
        'm.isFavorite',
      ])
      .where('m.deleted_at IS NULL')
      .andWhere('m.location IS NOT NULL')
      .orderBy('m.taken_at', 'DESC')
    if (user) applyVisibility(qb, 'm', user)

    const rows = await qb.getMany()
    const bucket = new Map<
      string,
      {
        key: string
        city: string
        province: string
        country: string
        label: string
        isChina: boolean
        count: number
        photoCount: number
        videoCount: number
        lat: number | null
        lon: number | null
        coverMediaId: string
        coverPath: string
        latestAt: Date
        earliestAt: Date
      }
    >()

    let totalTaggedMedia = 0
    for (const m of rows) {
      const loc = m.location || {}
      const rawCity = String(loc.city || '').trim()
      const rawCountry = String(loc.country || '').trim()
      if (!rawCity && !rawCountry) continue

      const matched = lookupChinaCity(rawCity)
      const city = matched ? matched.name : rawCity
      const country = rawCountry || (matched ? '中国' : '')
      const province = matched ? matched.province : ''

      totalTaggedMedia += 1
      const normCity = normalizeCityKey(city)
      const key = `${country}|${normCity || city}`.toLowerCase()
      const label = city || country
      const lat =
        typeof loc.lat === 'number' && Number.isFinite(loc.lat)
          ? loc.lat
          : matched
            ? matched.lat
            : null
      const lon =
        typeof loc.lon === 'number' && Number.isFinite(loc.lon)
          ? loc.lon
          : matched
            ? matched.lon
            : null
      const isChina = isChinaLocation(city, country, lat, lon)
      const cover = m.thumbnails?.s400 || m.thumbnailPath || ''
      const taken = m.takenAt ? new Date(m.takenAt) : new Date()
      const isVid = m.mediaType === 'VIDEO'

      const existing = bucket.get(key)
      if (!existing) {
        bucket.set(key, {
          key,
          city,
          province,
          country,
          label,
          isChina,
          count: 1,
          photoCount: isVid ? 0 : 1,
          videoCount: isVid ? 1 : 0,
          lat,
          lon,
          coverMediaId: m.id,
          coverPath: cover,
          latestAt: taken,
          earliestAt: taken,
        })
      } else {
        existing.count += 1
        if (isVid) existing.videoCount += 1
        else existing.photoCount += 1
        if (existing.lat === null && lat !== null) existing.lat = lat
        if (existing.lon === null && lon !== null) existing.lon = lon
        if (!existing.province && province) existing.province = province
        if (taken.getTime() > existing.latestAt.getTime()) {
          existing.latestAt = taken
          if (cover) {
            existing.coverPath = cover
            existing.coverMediaId = m.id
          }
        }
        if (taken.getTime() < existing.earliestAt.getTime()) {
          existing.earliestAt = taken
        }
      }
    }

    const places = [...bucket.values()].sort(
      (a, b) => b.count - a.count || b.latestAt.getTime() - a.latestAt.getTime(),
    )

    return {
      totalLocations: places.length,
      totalTaggedMedia,
      places,
    }
  }
}
