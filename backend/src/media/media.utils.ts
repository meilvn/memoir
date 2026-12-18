import { createReadStream, mkdirSync, unlinkSync, existsSync, renameSync } from 'fs'
import { extname, join } from 'path'
import { createHash } from 'crypto'
import ffmpeg from 'fluent-ffmpeg'
import { resolveDataDir } from '@common/utils/data-dir'

// 优先使用随安装包内置的 ffmpeg / ffprobe 可执行文件（免装系统依赖），缺失时自动回退系统 PATH
export function configureBundledFfmpeg() {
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

export const uploadDir = () => join(resolveDataDir(), 'uploads')
export const thumbDir = () => join(resolveDataDir(), 'thumbnails')
export const THUMB_WIDTH = 400
// 多档缩略图长边宽度：200 小卡片 / 400 列表 / 800 灯箱 / 1600 详情高清
export const THUMB_SIZES = [200, 400, 800, 1600, 2400]
export const TRASH_RETENTION_DAYS = 30
export const EXPORT_MAX_ITEMS = 500

/** 流式计算文件 SHA-256，避免 500MB 视频整文件 readFileSync 导致内存飙升 */
export function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(filePath)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('end', () => resolve(hash.digest('hex')))
    stream.on('error', reject)
  })
}

// recursive:true 本身幂等（目录已存在不报错），不要再前置 existsSync 判断：
// 「检查后创建」在多请求并发时会产生 TOCTOU 窗口（两个请求都判定不存在，第二个 mkdir 抛 EEXIST）。
export function ensureDir(dir: string) {
  mkdirSync(dir, { recursive: true })
}

export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Windows 上文件刚写完 / 被杀毒软件扫描时句柄短暂占用，改名会抛 EBUSY/EPERM，做几次短退避重试 */
const LOCKED_RENAME_ERRORS = new Set(['EBUSY', 'EPERM', 'ETXTBSY', 'EACCES'])

export async function renameWithRetry(src: string, dst: string, attempts = 3): Promise<void> {
  let lastErr: any = null
  for (let i = 0; i < attempts; i++) {
    try {
      renameSync(src, dst)
      return
    } catch (err: any) {
      lastErr = err
      if (!LOCKED_RENAME_ERRORS.has(err?.code) || i === attempts - 1) throw err
      await sleep(120 * (i + 1))
    }
  }
  throw lastErr
}

export function unlinkQuiet(path?: string) {
  if (!path) return
  try { unlinkSync(path) } catch {}
}

export function isVideo(mimeType: string, filename = '') {
  if (mimeType?.startsWith('video/')) return true
  // iPhone 相册回传 MOV 等文件时，multipart 里的 MIME 可能是空或 application/octet-stream，
  // 仅靠 MIME 会把视频误当图片走 sharp 解码并报“图片解码失败”，这里用扩展名兜底。
  const ext = extname(filename).toLowerCase()
  return ['.mp4', '.mov', '.m4v', '.mkv', '.webm', '.avi', '.3gp', '.hevc', '.ts'].includes(ext)
}

export function toStr(v: string | number) {
  return typeof v === 'number' ? String(v) : v
}
