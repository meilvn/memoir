import {
  Injectable,
  Inject,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  Logger,
} from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository, Brackets, In } from 'typeorm'
import { createWriteStream, mkdirSync, unlinkSync, copyFileSync, renameSync } from 'fs'
import { extname, join } from 'path'
import { randomUUID } from 'crypto'
import sharp from 'sharp'
import exifr from 'exifr'
import ffmpeg, { ffprobe } from 'fluent-ffmpeg'
import { Media } from '@media/entities/media.entity'
import { Album } from '@albums/entities/album.entity'
import { AlbumMedia } from '@albums/entities/album-media.entity'
import { Note } from '@notes/entities/note.entity'
import { QueryMediaDto } from '@media/dto/query-media.dto'
import { TaggingService } from '@media/tagging/tagging.service'
import { ConcurrencyLimit } from '@common/security/concurrency-limit'
import {
  ScopeUser,
  applyVisibility,
  visibilitySql,
  defaultVisibility,
  canMutate,
} from '@common/family-scope'

const UPLOAD_DIR = join(process.cwd(), 'uploads')
const THUMB_DIR = join(process.cwd(), 'thumbnails')
const THUMB_WIDTH = 400
// 多档缩略图长边宽度：200 小卡片 / 400 列表 / 800 灯箱 / 1600 详情高清
const THUMB_SIZES = [200, 400, 800, 1600]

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
    ensureDir(UPLOAD_DIR)
    ensureDir(THUMB_DIR)
  }

  async upload(file: Express.Multer.File, user: ScopeUser) {
    // sharp/ffmpeg 是 CPU 密集操作，并发过高会阻塞事件循环。
    // 限制同时处理的数量，超出的排队，队列满则返回 429。
    return this.uploadLimit.run(() => this.doUpload(file, user))
  }

  private async doUpload(file: Express.Multer.File, user: ScopeUser) {
    const uploadedBy = user.sub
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
      uploadedBy,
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

    const qb = this.mediaRepository.createQueryBuilder('m')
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
        const current = new Set(ids)
        ids = aiRows
          .filter((m) => {
            const loc = m.location || {}
            return (
              current.has(m.id) &&
              (String(loc.city || '').toLowerCase().includes(kw) ||
                String(loc.country || '').toLowerCase().includes(kw))
            )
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
      .where('m.thumbnail_path IS NOT NULL')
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
    const qb = this.mediaRepository.createQueryBuilder('m').where('m.id = :id', { id })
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
      .groupBy('m.year')
      .orderBy('m.year', 'DESC')
    if (user) applyVisibility(qb, 'm', user)
    return qb.getRawMany()
  }

  async getYears(user?: ScopeUser) {
    const qb = this.mediaRepository
      .createQueryBuilder('m')
      .select('DISTINCT m.year', 'year')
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
      .where(`strftime('%m-%d', m.taken_at) = :md`, { md })
      .andWhere('m.year <> :year', { year: now.getFullYear() })
      .orderBy('m.taken_at', 'DESC')
    if (user) applyVisibility(qb, 'm', user)
    return qb.getMany()
  }

  // 统计洞察：总量、类型、收藏、存储、年度分布、月度活跃、标签数、时间跨度
  async getStats(user?: ScopeUser) {
    const vis = user ? visibilitySql(user) : { sql: '1=1', params: [] }
    const row = async (sql: string, ...extra: any[]) =>
      (await this.mediaRepository.query(sql, [...vis.params, ...extra]))[0]

    const total = (await row(`SELECT COUNT(*) c FROM media WHERE ${vis.sql}`)).c as number
    if (!total) {
      return {
        total: 0, photos: 0, videos: 0, favorites: 0,
        storageBytes: 0, years: [], yearMax: 0,
        busiestMonth: null, span: null, tagCount: 0, noteCount: 0,
        aiTags: [], sceneCategories: [], emotionalTones: [],
      }
    }

    const byType = await this.mediaRepository.query(
      `SELECT media_type t, COUNT(*) c FROM media WHERE ${vis.sql} GROUP BY media_type`,
      vis.params,
    )
    const fav = (await row(`SELECT COUNT(*) c FROM media WHERE ${vis.sql} AND is_favorite = 1`)).c as number
    const storage = (await row(`SELECT COALESCE(SUM(file_size), 0) s FROM media WHERE ${vis.sql}`)).s as number
    const years = await this.mediaRepository.query(
      `SELECT year y, COUNT(*) c FROM media WHERE ${vis.sql} GROUP BY year ORDER BY y`,
      vis.params,
    )
    // 月度活跃：跨所有年份统计"几月最常有记录"
    const months = await this.mediaRepository.query(
      `SELECT month m, COUNT(*) c FROM media WHERE ${vis.sql} GROUP BY month ORDER BY c DESC, m`,
      vis.params,
    )
    const span = await this.mediaRepository.query(
      `SELECT MIN(year) minY, MAX(year) maxY FROM media WHERE ${vis.sql}`,
      vis.params,
    )
    // 笔记统计同样限定在可见媒体内
    const noteCount = (
      await this.mediaRepository.query(
        `SELECT COUNT(*) c FROM notes WHERE media_id IN (SELECT id FROM media WHERE ${vis.sql})`,
        vis.params,
      )
    )[0].c as number

    // 标签去重数：必须走实体仓库（query() 返回的是 JSONB 二进制 Buffer，无法 JSON.parse）
    const visibleIds: string[] = (
      await this.mediaRepository.query(`SELECT id FROM media WHERE ${vis.sql}`, vis.params)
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
      .where('m.year = :year', { year })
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
      .where('m.year = :year AND m.month = :month', { year, month })
      .groupBy('m.day')
      .orderBy('m.day', 'ASC')
    if (user) applyVisibility(qb, 'm', user)
    return qb.getRawMany()
  }

  async remove(id: string, user?: ScopeUser) {
    // 先取出路径再条件删除：DELETE ... WHERE id = 影响行数为 0 说明已被其他并发请求删掉，
    // 直接按幂等处理（返回成功），避免第二次删除抛 EntityNotFound 变成 500。
    const media = await this.mediaRepository.findOne({
      where: { id },
      select: { id: true, originalPath: true, thumbnailPath: true, thumbnails: true, uploadedBy: true },
    })
    if (!media) return { message: '媒体已删除' }

    // 仅上传者本人或管理员可删
    if (user && !canMutate(user, media.uploadedBy)) {
      throw new ForbiddenException('无权删除该媒体')
    }

    const res = await this.mediaRepository.delete({ id: media.id })
    if (!res.affected) return { message: '媒体已删除' }

    // 库删成功后再删文件（原图 + 各档缩略图）。文件删除失败只记日志，不回滚数据库：
    // 库里有记录而文件缺失是「显示破图」，文件残留只是占空间，后者由定期清扫任务处理。
    const paths = [media.originalPath, media.thumbnailPath]
    if (media.thumbnails) paths.push(...Object.values(media.thumbnails))
    for (const p of [...new Set(paths)]) {
      try {
        const fp = join(process.cwd(), ...p.replace(/^\/+/, '').split('/'))
        unlinkSync(fp)
      } catch (e: any) {
        if (e?.code !== 'ENOENT') {
          this.logger.warn(`删除媒体文件失败 ${p}: ${e?.message}`)
        }
      }
    }

    return { message: '媒体已删除' }
  }
}
