import { Repository, In } from 'typeorm'
import { Media } from '@media/entities/media.entity'
import { Note } from '@notes/entities/note.entity'
import { visibilitySql, ScopeUser } from '@common/family-scope'

export async function computeMediaStats(repo: Repository<Media>, user?: ScopeUser) {
  const vis = user ? visibilitySql(user) : { sql: '1=1', params: [] }
  const activeSql = `(${vis.sql}) AND deleted_at IS NULL`
  const row = async (sql: string, ...extra: any[]) =>
    (await repo.query(sql, [...vis.params, ...extra]))[0]

  const total = (await row(`SELECT COUNT(*) c FROM media WHERE ${activeSql}`)).c as number
  if (!total) {
    return {
      total: 0, photos: 0, videos: 0, favorites: 0,
      storageBytes: 0, years: [], yearMax: 0,
      busiestMonth: null, span: null, tagCount: 0, noteCount: 0,
      aiTags: [], sceneCategories: [], emotionalTones: [],
    }
  }

  const byType = await repo.query(
    `SELECT media_type t, COUNT(*) c FROM media WHERE ${activeSql} GROUP BY media_type`,
    vis.params,
  )
  const fav = (await row(`SELECT COUNT(*) c FROM media WHERE ${activeSql} AND is_favorite = 1`)).c as number
  const storage = (await row(`SELECT COALESCE(SUM(file_size), 0) s FROM media WHERE ${activeSql}`)).s as number
  const years = await repo.query(
    `SELECT year y, COUNT(*) c FROM media WHERE ${activeSql} GROUP BY year ORDER BY y`,
    vis.params,
  )
  // 月度活跃：跨所有年份统计"几月最常有记录"
  const months = await repo.query(
    `SELECT month m, COUNT(*) c FROM media WHERE ${activeSql} GROUP BY month ORDER BY c DESC, m`,
    vis.params,
  )
  const span = await repo.query(
    `SELECT MIN(year) minY, MAX(year) maxY FROM media WHERE ${activeSql}`,
    vis.params,
  )
  // 笔记统计同样限定在可见且未删除媒体内
  const noteCount = (
    await repo.query(
      `SELECT COUNT(*) c FROM notes WHERE media_id IN (SELECT id FROM media WHERE ${activeSql})`,
      vis.params,
    )
  )[0].c as number

  // 标签去重数：必须走实体仓库（query() 返回的是 JSONB 二进制 Buffer，无法 JSON.parse）
  const visibleIds: string[] = (
    await repo.query(`SELECT id FROM media WHERE ${activeSql}`, vis.params)
  ).map((r: any) => r.id)
  const noteRows = visibleIds.length
    ? await repo.manager.find(Note, {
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
    ? await repo.manager.find(Media, {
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
