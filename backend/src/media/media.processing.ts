import { join } from 'path'
import sharp from 'sharp'
import exifr from 'exifr'
import { ffprobe } from 'fluent-ffmpeg'
import { findNearestChinaCity } from '@common/utils/china-cities'
import { inferTakenAtFromFilename, parseLastModified } from '@common/utils/media-date'
import { THUMB_SIZES } from '@media/media.utils'

export interface UploadedMediaProbe {
  width: number
  height: number
  duration: number | null
  exifData: Record<string, any>
  takenAt: Date
  initialLocation: Record<string, any> | null
}

/**
 * 读取上传文件的尺寸 / 时长 / EXIF / GPS，并按 4 级兜底推导拍摄时间：
 * EXIF -> 视频 creation_time -> 文件名/微信时间戳 -> 文件 lastModified -> 当前时间。
 */
export async function probeUploadedMedia(
  tmpPath: string,
  originalname: string,
  lastModified: string | number | undefined,
  video: boolean,
  photoBuffer: Buffer | null,
): Promise<UploadedMediaProbe> {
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
    const meta = await sharp(photoBuffer ?? tmpPath).metadata()
    width = meta.width || 0
    height = meta.height || 0
  } catch {
    // video or unsupported
  }

  // Video: get duration, creation date (Apple quicktime.creationdate 优先), dimensions & ISO6709 GPS via ffprobe
  if (video) {
    const probe = await new Promise<{
      duration: number
      creationTime: Date | null
      width: number
      height: number
      lat: number | null
      lon: number | null
    }>((resolve) => {
      ffprobe(tmpPath, (err, info) => {
        if (err)
          return resolve({ duration: 0, creationTime: null, width: 0, height: 0, lat: null, lon: null })
        const fmt: any = (info as any)?.format || {}
        const streams: any[] = (info as any)?.streams || []
        // 苹果真拍摄时间在 com.apple.quicktime.creationdate；标准 creation_time 会在转码后被刷新成转码时刻
        const rawDate =
          fmt?.tags?.['com.apple.quicktime.creationdate'] ||
          streams
            .find((s) => s?.tags?.['com.apple.quicktime.creationdate'])
            ?.tags?.['com.apple.quicktime.creationdate'] ||
          fmt?.tags?.creation_time ||
          streams.find((s) => s?.tags?.creation_time)?.tags?.creation_time
        const parsedTag = rawDate ? new Date(rawDate) : null
        const validTag =
          parsedTag && !Number.isNaN(parsedTag.getTime()) && parsedTag.getFullYear() >= 1970
            ? parsedTag
            : null

        const videoStream = streams.find((s) => s?.codec_type === 'video')
        const vw = Number(videoStream?.width) || 0
        const vh = Number(videoStream?.height) || 0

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
          width: vw,
          height: vh,
          lat: lat !== null && Number.isFinite(lat) ? lat : null,
          lon: lon !== null && Number.isFinite(lon) ? lon : null,
        })
      })
    })
    duration = probe.duration
    videoCreationTime = probe.creationTime
    if (probe.width) width = probe.width
    if (probe.height) height = probe.height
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
  if (!takenAt) takenAt = inferTakenAtFromFilename(originalname)
  if (!takenAt) takenAt = parseLastModified(lastModified)
  if (!takenAt) takenAt = new Date()

  return { width, height, duration, exifData, takenAt, initialLocation }
}

export async function generateUploadThumbnails(params: {
  video: boolean
  photoBuffer: Buffer | null
  absPath: string
  thumbAbsDir: string
  thumbName: string
  safeName: string
  ext: string
  duration: number | null
  thumbRelUrl: string
  thumbAbsPath: string
  extractVideoThumb: (
    absPath: string,
    folder: string,
    filename: string,
    duration?: number | null,
  ) => Promise<boolean>
}): Promise<{ thumbnails: Record<string, string>; generated: string[] }> {
  const {
    video,
    photoBuffer,
    absPath,
    thumbAbsDir,
    thumbName,
    safeName,
    ext,
    duration,
    thumbRelUrl,
    thumbAbsPath,
    extractVideoThumb,
  } = params
  const thumbnails: Record<string, string> = {}
  const generated: string[] = []

  if (video) {
    // 视频只抽一帧（400 档），多档帧意义不大；仅在文件确实生成后才写入缩略图路径
    const thumbOk = await extractVideoThumb(absPath, thumbAbsDir, thumbName, duration)
    if (thumbOk) {
      generated.push(thumbAbsPath)
      thumbnails.s400 = `${thumbRelUrl}/${thumbName}`
    }
  } else {
    // 原图只解码 1 次，clone 出 4 档缩略图，显著降低高像素照片的 CPU 与内存开销
    // 复用前面读好的 Buffer，避免再打开原图文件句柄
    const base = sharp(photoBuffer ?? absPath).rotate()
    for (const size of THUMB_SIZES) {
      const name = safeName.replace(ext, `_thumb_${size}.jpg`)
      const abs = join(thumbAbsDir, name)
      await base
        .clone()
        .resize(size, null, { withoutEnlargement: true })
        .jpeg({ quality: 80 })
        .toFile(abs)
      generated.push(abs)
      thumbnails[`s${size}`] = `${thumbRelUrl}/${name}`
    }
  }

  return { thumbnails, generated }
}
