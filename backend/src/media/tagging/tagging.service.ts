import { Injectable, Logger, NotFoundException, ForbiddenException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { join } from 'path'
import { Media } from '@media/entities/media.entity'
import { ScopeUser, canMutate } from '@common/family-scope'
import { resolveDataDir } from '@common/utils/data-dir'
import { findNearestChinaCity } from '@common/utils/china-cities'
import { VisionProvider, TagInput, TagResult } from './tag-result'
import { OllamaProvider } from './providers/ollama.provider'
import { PyimgtagProvider } from './providers/pyimgtag.provider'

/** 把 `/uploads/...` 这样的相对路径解析成本机绝对路径 */
function resolveAbs(rel: string | null | undefined): string {
  return join(resolveDataDir(), ...(rel || '').replace(/^\/+/, '').split('/'))
}

/**
 * 本地打标编排：负责入队、调用 provider、把结果回写媒体表。
 * 打标全程在本机完成；provider 不可用/失败时落 FAILED，不阻塞上传与浏览。
 */
@Injectable()
export class TaggingService {
  private readonly logger = new Logger(TaggingService.name)
  private readonly provider: VisionProvider | null

  constructor(
    @InjectRepository(Media)
    private mediaRepository: Repository<Media>,
  ) {
    this.provider = this.resolveProvider()
  }

  /** 上传成功后异步触发；不 await，主流程不被打标耗时阻塞 */
  enqueueTag(mediaId: string): void {
    void this.runTag(mediaId).catch((e) => {
      this.logger.error(`打标异常 ${mediaId}: ${e?.message || e}`)
    })
  }

  /** 手动重试：先校验权限，置回 PENDING 再入队 */
  async retag(mediaId: string, user?: ScopeUser) {
    const media = await this.mediaRepository.findOne({
      where: { id: mediaId },
      select: { id: true, uploadedBy: true },
    })
    if (!media) throw new NotFoundException('媒体不存在')
    if (user && !canMutate(user, media.uploadedBy)) {
      throw new ForbiddenException('无权修改该媒体')
    }

    await this.mediaRepository.update(mediaId, { tagStatus: 'PENDING' })
    this.enqueueTag(mediaId)
    return { id: mediaId, tagStatus: 'PENDING' as const }
  }

  private async runTag(mediaId: string): Promise<void> {
    const media = await this.mediaRepository.findOne({ where: { id: mediaId } })
    if (!media) return

    if (!this.provider) {
      await this.markFailed(mediaId, '未配置打标 provider（TAG_PROVIDER=none）')
      return
    }

    // 输入图优先用缩略图/视频帧，避免读原图；缩略图缺失时回退原图
    const inputPath = resolveAbs(media.thumbnailPath || media.originalPath)
    const input: TagInput = {
      mediaId,
      filePath: inputPath,
      mediaType: media.mediaType,
      exifData: media.exifData,
    }

    try {
      const result = await this.provider.tag(input)
      const location = this.mergeLocation(media.exifData, result, media.location)

      await this.mediaRepository.update(mediaId, {
        tagStatus: 'DONE',
        aiTags: result.aiTags,
        sceneSummary: result.sceneSummary,
        sceneCategory: result.sceneCategory,
        emotionalTone: result.emotionalTone,
        location: location as Record<string, any> | null,
        significance: result.significance,
        taggedAt: new Date(),
      })
    } catch (e: any) {
      await this.markFailed(mediaId, e?.message || '打标失败')
    }
  }

  /** 合并地点：保留上传时 GPS 自动识别或用户手动补录的地点，不让模型空值覆盖已有城市 */
  private mergeLocation(
    exif: Record<string, any> | null,
    result: TagResult,
    existing?: Record<string, any> | null,
  ) {
    const loc = result.location || {}
    const prev = existing || {}
    let lat = loc.lat ?? prev.lat ?? null
    let lon = loc.lon ?? prev.lon ?? null

    if (exif) {
      if (lat == null && exif.GPSLatitude != null) lat = Number(exif.GPSLatitude)
      if (lon == null && exif.GPSLongitude != null) lon = Number(exif.GPSLongitude)
      if (lat == null && exif.latitude != null) lat = Number(exif.latitude)
      if (lon == null && exif.longitude != null) lon = Number(exif.longitude)
    }

    let city = loc.city || prev.city || null
    let country = loc.country || prev.country || null
    if (!city && Number.isFinite(lat) && Number.isFinite(lon)) {
      const matched = findNearestChinaCity(lat, lon, 150)
      if (matched) {
        city = matched.name
        if (!country) country = '中国'
      }
    }

    if (!city && !country && lat == null && lon == null) return null
    return {
      city,
      country,
      lat: Number.isFinite(lat) ? lat : null,
      lon: Number.isFinite(lon) ? lon : null,
    }
  }

  private async markFailed(mediaId: string, reason: string): Promise<void> {
    await this.mediaRepository.update(mediaId, { tagStatus: 'FAILED' })
    this.logger.warn(`媒体 ${mediaId} 打标失败: ${reason}`)
  }

  private resolveProvider(): VisionProvider | null {
    const kind = (process.env.TAG_PROVIDER || 'ollama').toLowerCase()
    if (kind === 'none') return null
    if (kind === 'pyimgtag') return new PyimgtagProvider()
    return new OllamaProvider()
  }
}
