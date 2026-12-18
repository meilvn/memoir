import { BadRequestException } from '@nestjs/common'

export type MediaSortBy = 'newest' | 'oldest' | 'name'

interface MediaCursorPayload {
  v: 1
  s: MediaSortBy
  k: string
  id: string
}

export interface DecodedMediaCursor {
  sortBy: MediaSortBy
  key: string
  id: string
}

export function normalizeSortBy(sortBy?: string): MediaSortBy {
  return sortBy === 'oldest' || sortBy === 'name' ? sortBy : 'newest'
}

export function encodeMediaCursor(
  sortBy: MediaSortBy,
  item: { id: string; takenAt?: Date | string; filename?: string },
): string {
  const key =
    sortBy === 'name'
      ? String(item.filename ?? '')
      : new Date(item.takenAt as any).toISOString()
  const payload: MediaCursorPayload = { v: 1, s: sortBy, k: key, id: item.id }
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
}

export function decodeMediaCursor(raw: string, expectedSortBy: MediaSortBy): DecodedMediaCursor {
  if (typeof raw !== 'string' || !raw || raw.length > 512 || !/^[A-Za-z0-9_-]+$/.test(raw)) {
    throw new BadRequestException('无效的分页游标')
  }
  let parsed: any
  try {
    parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'))
  } catch {
    throw new BadRequestException('无效的分页游标')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new BadRequestException('无效的分页游标')
  }
  const { s, k, id } = parsed
  if (s !== 'newest' && s !== 'oldest' && s !== 'name') {
    throw new BadRequestException('无效的分页游标')
  }
  if (s !== expectedSortBy) {
    throw new BadRequestException('分页游标与当前排序方式不匹配')
  }
  if (typeof id !== 'string' || !id) {
    throw new BadRequestException('无效的分页游标')
  }
  if (typeof k !== 'string') {
    throw new BadRequestException('无效的分页游标')
  }
  if (s === 'name') {
    return { sortBy: s, key: k, id }
  }
  const date = new Date(k)
  if (Number.isNaN(date.getTime())) {
    throw new BadRequestException('无效的分页游标')
  }
  return { sortBy: s, key: date.toISOString(), id }
}
