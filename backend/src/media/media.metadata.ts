import { BadRequestException } from '@nestjs/common'
import { Media } from '@media/entities/media.entity'
import { UpdateMediaMetadataDto } from '@media/dto/update-media-metadata.dto'
import { lookupChinaCity, normalizeCityKey } from '@common/utils/china-cities'

export function buildMetadataPatch(
  dto: UpdateMediaMetadataDto,
  existingLocation?: Record<string, any> | null,
): Partial<Media> {
  const patch: Partial<Media> = {}

  if (dto.takenAt !== undefined) {
    const parsed = new Date(dto.takenAt)
    if (Number.isNaN(parsed.getTime()) || parsed.getFullYear() < 1900) {
      throw new BadRequestException('拍摄日期格式无效')
    }
    patch.takenAt = parsed
    patch.year = parsed.getFullYear()
    patch.month = parsed.getMonth() + 1
    patch.day = parsed.getDate()
  }

  if (dto.clearLocation) {
    patch.location = null
  } else if (
    dto.city !== undefined ||
    dto.district !== undefined ||
    dto.country !== undefined ||
    dto.lat !== undefined ||
    dto.lon !== undefined
  ) {
    const prev = existingLocation || {}
    const rawCity = dto.city !== undefined ? dto.city.trim() : String(prev.city || '').trim()
    const rawCountry =
      dto.country !== undefined ? dto.country.trim() : String(prev.country || '').trim()

    const matched = lookupChinaCity(rawCity)
    const city = matched ? matched.name : rawCity || undefined
    const sameCity =
      Boolean(city && prev.city && normalizeCityKey(city) === normalizeCityKey(String(prev.city)))
    // 显式传入 district 时以传入值为准（传空串表示清除区县）；未传时仅在同城保留原区县
    const rawDistrict =
      dto.district !== undefined
        ? dto.district.trim()
        : sameCity || dto.city === undefined
          ? String(prev.district || '').trim()
          : ''
    const district = rawDistrict || undefined

    if (!rawCity && !district && !rawCountry && dto.lat === undefined && dto.lon === undefined) {
      patch.location = null
    } else {
      const country = rawCountry || (matched ? '中国' : undefined)
      const lat =
        dto.lat !== undefined
          ? dto.lat
          : matched
            ? matched.lat
            : sameCity && typeof prev.lat === 'number'
              ? prev.lat
              : undefined
      const lon =
        dto.lon !== undefined
          ? dto.lon
          : matched
            ? matched.lon
            : sameCity && typeof prev.lon === 'number'
              ? prev.lon
              : undefined

      patch.location = {
        ...(city ? { city } : {}),
        ...(district ? { district } : {}),
        ...(country ? { country } : {}),
        ...(typeof lat === 'number' ? { lat } : {}),
        ...(typeof lon === 'number' ? { lon } : {}),
      }
    }
  }

  return patch
}
