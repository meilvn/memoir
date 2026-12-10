const MIN_YEAR = 1900

function isValidCalendarDate(
  year: number,
  month: number,
  day: number,
  hour = 12,
  minute = 0,
  second = 0,
  now = new Date(),
): Date | null {
  const maxYear = now.getFullYear() + 1
  if (year < MIN_YEAR || year > maxYear) return null
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) return null

  const d = new Date(year, month - 1, day, hour, minute, second)
  if (
    Number.isNaN(d.getTime()) ||
    d.getFullYear() !== year ||
    d.getMonth() !== month - 1 ||
    d.getDate() !== day
  ) {
    return null
  }
  // 排除未来超过 1 天的误匹配数字
  if (d.getTime() > now.getTime() + 24 * 3600 * 1000) return null
  return d
}

/**
 * 从文件名中兜底推断拍摄/保存日期：
 * 1) 明确日期时间：微信图片_20240815193022 / IMG_20230501_142033 / 2021-07-18 15.22.10
 * 2) 13 位毫秒 Unix 时间戳：mmexport1705312456789 / wx_camera_1705312456789
 * 3) 带前缀的 10 位秒级时间戳：mmexport1705312456
 */
export function inferTakenAtFromFilename(filename?: string | null, now = new Date()): Date | null {
  if (!filename) return null
  const base = String(filename).replace(/\.[^.]+$/, '')

  // 1) YYYY[-_.]MM[-_.]DD 可选时间 HH[-_.:]mm[-_.:]ss
  const sepMatch = base.match(
    /(?:^|[^\d])((?:19|20)\d{2})[-_.年](\d{1,2})[-_.月](\d{1,2})日?(?:[T _.-](\d{2})[-_.:]?(\d{2})[-_.:]?(\d{2})?)?(?:[^\d]|$)/,
  )
  if (sepMatch) {
    const d = isValidCalendarDate(
      Number(sepMatch[1]),
      Number(sepMatch[2]),
      Number(sepMatch[3]),
      sepMatch[4] ? Number(sepMatch[4]) : 12,
      sepMatch[5] ? Number(sepMatch[5]) : 0,
      sepMatch[6] ? Number(sepMatch[6]) : 0,
      now,
    )
    if (d) return d
  }

  // 2) 紧凑格式：YYYYMMDD_HHmmss 或 YYYYMMDDHHmmss 或 YYYYMMDD（微信图片_20240815193022 / IMG_20230501_142033）
  const compactMatch = base.match(
    /(?:^|[^\d])((?:19|20)\d{2})(\d{2})(\d{2})(?:[_-]?(\d{2})(\d{2})(\d{2}))?(?:[^\d]|$)/,
  )
  if (compactMatch) {
    const d = isValidCalendarDate(
      Number(compactMatch[1]),
      Number(compactMatch[2]),
      Number(compactMatch[3]),
      compactMatch[4] ? Number(compactMatch[4]) : 12,
      compactMatch[5] ? Number(compactMatch[5]) : 0,
      compactMatch[6] ? Number(compactMatch[6]) : 0,
      now,
    )
    if (d) return d
  }

  // 3) 13 位毫秒级时间戳（mmexport1705312456789 / wx_camera_1705312456789）
  const msMatch = base.match(/(?:^|[^\d])(1[0-9]{12})(?:[^\d]|$)/)
  if (msMatch) {
    const ms = Number(msMatch[1])
    const minMs = Date.UTC(2000, 0, 1)
    const maxMs = now.getTime() + 24 * 3600 * 1000
    if (ms >= minMs && ms <= maxMs) {
      const d = new Date(ms)
      if (!Number.isNaN(d.getTime())) return d
    }
  }

  // 4) 带微信/相机前缀的 10 位秒级时间戳
  const secMatch = base.match(/(?:mmexport|wx_camera|wechat|img|vid)[_-]?(1[0-9]{9})(?:[^\d]|$)/i)
  if (secMatch) {
    const ms = Number(secMatch[1]) * 1000
    const minMs = Date.UTC(2000, 0, 1)
    const maxMs = now.getTime() + 24 * 3600 * 1000
    if (ms >= minMs && ms <= maxMs) {
      const d = new Date(ms)
      if (!Number.isNaN(d.getTime())) return d
    }
  }

  return null
}

export function parseLastModified(raw?: string | number | null, now = new Date()): Date | null {
  if (raw === undefined || raw === null || raw === '') return null
  const num = Number(raw)
  const d = Number.isFinite(num) && num > 0 ? new Date(num) : new Date(String(raw))
  if (Number.isNaN(d.getTime())) return null
  const minMs = Date.UTC(1970, 0, 1)
  const maxMs = now.getTime() + 24 * 3600 * 1000
  if (d.getTime() < minMs || d.getTime() > maxMs) return null
  return d
}
