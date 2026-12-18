import { BadRequestException } from '@nestjs/common'
import { Repository, In } from 'typeorm'
import { readFileSync, existsSync } from 'fs'
import { extname, join } from 'path'
import { Media } from '@media/entities/media.entity'
import { AlbumMedia } from '@albums/entities/album-media.entity'
import { Note } from '@notes/entities/note.entity'
import { MediaFace } from '../people/entities/media-face.entity'
import { ExportMediaDto } from '@media/dto/export-media.dto'
import { buildZipBuffer, ZipEntryInput } from '@common/utils/zip-builder'
import { applyVisibility, ScopeUser } from '@common/family-scope'
import { resolveDataDir } from '@common/utils/data-dir'
import { EXPORT_MAX_ITEMS } from '@media/media.utils'

export async function exportMediaZip(
  repo: Repository<Media>,
  dto: ExportMediaDto,
  user: ScopeUser,
  resolveAlbumName: (albumId: string) => Promise<string>,
): Promise<{ filename: string; buffer: Buffer; count: number }> {
  const albumName = dto.albumId ? await resolveAlbumName(dto.albumId) : ''

  const qb = repo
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

  const notes = await repo.manager.find(Note, {
    where: { mediaId: In(medias.map((m) => m.id)) },
  })
  const noteMap = new Map(notes.map((n) => [n.mediaId, n]))
  const { filename, buffer, count } = assembleExportArchive(medias, noteMap, albumName)
  return { filename, buffer, count }
}

export function assembleExportArchive(
  medias: Media[],
  noteMap: Map<string, Note>,
  albumName: string,
): { filename: string; buffer: Buffer; count: number } {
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
