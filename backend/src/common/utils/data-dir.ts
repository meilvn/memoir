import { isAbsolute, resolve } from 'path'

/**
 * 统一数据根目录。
 *
 * - 桌面端由 Electron 注入 DATA_DIR，所有落盘文件（数据库、原图、缩略图、备份）
 *   都收口到系统 userData 下，避免「上传写在 A 处、静态服务读 B 处」导致 404。
 * - Web 端不传 DATA_DIR，行为退回 process.cwd()，与既有开发/部署方式完全一致。
 */
export function resolveDataDir(): string {
  const raw = process.env.DATA_DIR
  if (!raw) return process.cwd()
  return isAbsolute(raw) ? resolve(raw) : resolve(process.cwd(), raw)
}
