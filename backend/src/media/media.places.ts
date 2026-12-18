import { Repository } from 'typeorm'
import { Media } from '@media/entities/media.entity'
import { applyVisibility, ScopeUser } from '@common/family-scope'
import { lookupChinaCity, normalizeCityKey, isChinaLocation } from '@common/utils/china-cities'

/** 家庭足迹聚合：按城市/国家统计带地点信息的回忆，附坐标、封面、照片/视频数、省份、区县汇总与可用年份 */
export async function computePlaces(repo: Repository<Media>, user?: ScopeUser, year?: number) {
  const validYear = year && Number.isInteger(year) && year >= 1900 ? year : undefined
  const qb = repo
    .createQueryBuilder('m')
    .select([
      'm.id',
      'm.mediaType',
      'm.thumbnailPath',
      'm.thumbnails',
      'm.takenAt',
      'm.year',
      'm.location',
      'm.isFavorite',
    ])
    .where('m.deleted_at IS NULL')
    .andWhere('m.location IS NOT NULL')
    .orderBy('m.taken_at', 'DESC')
  if (user) applyVisibility(qb, 'm', user)

  const rows = await qb.getMany()
  const yearSet = new Set<number>()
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
      districtMap: Map<string, { name: string; count: number; photoCount: number; videoCount: number }>
    }
  >()

  let totalTaggedMedia = 0
  for (const m of rows) {
    const loc = m.location || {}
    const rawCity = String(loc.city || '').trim()
    const rawCountry = String(loc.country || '').trim()
    const rawDistrict = String(loc.district || '').trim()
    if (!rawCity && !rawCountry) continue

    const taken = m.takenAt ? new Date(m.takenAt) : new Date()
    const rowYear = m.year || taken.getFullYear()
    if (rowYear >= 1900) yearSet.add(rowYear)
    if (validYear && rowYear !== validYear) continue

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
    const isVid = m.mediaType === 'VIDEO'

    let existing = bucket.get(key)
    if (!existing) {
      existing = {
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
        districtMap: new Map(),
      }
      bucket.set(key, existing)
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

    if (rawDistrict) {
      const dHit = existing.districtMap.get(rawDistrict)
      if (!dHit) {
        existing.districtMap.set(rawDistrict, {
          name: rawDistrict,
          count: 1,
          photoCount: isVid ? 0 : 1,
          videoCount: isVid ? 1 : 0,
        })
      } else {
        dHit.count += 1
        if (isVid) dHit.videoCount += 1
        else dHit.photoCount += 1
      }
    }
  }

  const places = [...bucket.values()]
    .sort((a, b) => b.count - a.count || b.latestAt.getTime() - a.latestAt.getTime())
    .map(({ districtMap, ...rest }) => ({
      ...rest,
      districts: [...districtMap.values()].sort((a, b) => b.count - a.count),
    }))

  const availableYears = [...yearSet].sort((a, b) => b - a)

  return {
    totalLocations: places.length,
    totalTaggedMedia,
    availableYears,
    year: validYear ?? null,
    places,
  }
}
