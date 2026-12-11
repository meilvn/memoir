import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { FamilyMilestone } from './entities/family-milestone.entity'
import { CreateMilestoneDto, UpdateMilestoneDto } from './dto/milestone.dto'
import { Media } from '@media/entities/media.entity'
import { ScopeUser, applyVisibility } from '@common/family-scope'

const MS_PER_DAY = 24 * 60 * 60 * 1000
const MATCH_WINDOW_DAYS = 3

function safeLocalDate(year: number, month: number, day: number): Date {
  // 处理闰年 2 月 29 日在平年回落到 2 月 28 日
  const lastDay = new Date(year, month, 0).getDate()
  return new Date(year, month - 1, Math.min(day, lastDay))
}

function formatYmd(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function computeMilestoneCountdown(
  milestoneDate: string,
  repeatYearly: boolean,
  now = new Date(),
) {
  const [origY, origM, origD] = milestoneDate.split('-').map(Number)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())

  if (repeatYearly) {
    let target = safeLocalDate(today.getFullYear(), origM, origD)
    if (target.getTime() < today.getTime()) {
      target = safeLocalDate(today.getFullYear() + 1, origM, origD)
    }
    const daysUntilNext = Math.round((target.getTime() - today.getTime()) / MS_PER_DAY)
    const yearsCount = Math.max(0, target.getFullYear() - origY)
    return {
      daysUntilNext,
      isToday: daysUntilNext === 0,
      nextOccurrenceDate: formatYmd(target),
      yearsCount,
      isPast: false,
    }
  }

  const target = safeLocalDate(origY, origM, origD)
  const diffDays = Math.round((target.getTime() - today.getTime()) / MS_PER_DAY)
  return {
    daysUntilNext: diffDays,
    isToday: diffDays === 0,
    nextOccurrenceDate: milestoneDate,
    yearsCount: Math.max(0, today.getFullYear() - origY),
    isPast: diffDays < 0,
  }
}

function isMediaNearMilestone(
  media: Pick<Media, 'year' | 'month' | 'day'>,
  milestoneDate: string,
  repeatYearly: boolean,
): boolean {
  if (!media.year || !media.month || !media.day) return false
  const [origY, origM, origD] = milestoneDate.split('-').map(Number)
  const mDate = safeLocalDate(media.year, media.month, media.day)

  if (!repeatYearly) {
    const target = safeLocalDate(origY, origM, origD)
    return Math.abs(mDate.getTime() - target.getTime()) <= MATCH_WINDOW_DAYS * MS_PER_DAY
  }

  // 检查同一年及跨年边界（如 12 月 31 日 ↔ 1 月 1 日）
  for (const y of [media.year - 1, media.year, media.year + 1]) {
    const anchor = safeLocalDate(y, origM, origD)
    if (Math.abs(mDate.getTime() - anchor.getTime()) <= MATCH_WINDOW_DAYS * MS_PER_DAY) {
      return true
    }
  }
  return false
}

@Injectable()
export class MilestonesService {
  constructor(
    @InjectRepository(FamilyMilestone) private repo: Repository<FamilyMilestone>,
    @InjectRepository(Media) private mediaRepo: Repository<Media>,
  ) {}

  private async getVisibleMedias(user: ScopeUser) {
    const qb = this.mediaRepo
      .createQueryBuilder('m')
      .select([
        'm.id',
        'm.filename',
        'm.thumbnailPath',
        'm.thumbnails',
        'm.originalPath',
        'm.mediaType',
        'm.takenAt',
        'm.year',
        'm.month',
        'm.day',
        'm.isFavorite',
        'm.location',
        'm.sceneSummary',
      ])
      .where('m.deleted_at IS NULL')
      .orderBy('m.taken_at', 'DESC')
    applyVisibility(qb, 'm', user)
    return qb.getMany()
  }

  private assertAccess(item: FamilyMilestone, user: ScopeUser) {
    if (user.role === 'ADMIN') return
    if (item.familyId && user.familyId && item.familyId === user.familyId) return
    if (item.createdBy && item.createdBy === user.sub) return
    throw new ForbiddenException('无权操作该纪念日')
  }

  async findAll(user: ScopeUser) {
    const qb = this.repo.createQueryBuilder('ms')
    if (user.role !== 'ADMIN') {
      if (user.familyId) {
        qb.where('(ms.family_id = :fid OR (ms.family_id IS NULL AND ms.created_by = :uid))', {
          fid: user.familyId,
          uid: user.sub,
        })
      } else {
        qb.where('ms.family_id IS NULL AND ms.created_by = :uid', { uid: user.sub })
      }
    }
    const rows = await qb.getMany()
    const medias = rows.length ? await this.getVisibleMedias(user) : []
    const mediaById = new Map(medias.map((m) => [m.id, m]))
    const now = new Date()

    const enriched = rows.map((ms) => {
      const countdown = computeMilestoneCountdown(ms.milestoneDate, ms.repeatYearly, now)
      const matched = medias.filter((m) => isMediaNearMilestone(m, ms.milestoneDate, ms.repeatYearly))
      const coverMedia = (ms.coverMediaId ? mediaById.get(ms.coverMediaId) : null) || matched[0] || null
      return {
        ...ms,
        ...countdown,
        matchedCount: matched.length,
        coverPath: coverMedia ? coverMedia.thumbnails?.s400 || coverMedia.thumbnailPath : '',
      }
    })

    // 未到来的按倒计时升序排前面，已过期的非循环纪念日排后面
    return enriched.sort((a, b) => {
      const aPast = a.daysUntilNext < 0 ? 1 : 0
      const bPast = b.daysUntilNext < 0 ? 1 : 0
      if (aPast !== bPast) return aPast - bPast
      if (aPast === 0) return a.daysUntilNext - b.daysUntilNext
      return b.daysUntilNext - a.daysUntilNext
    })
  }

  async findMedia(id: string, user: ScopeUser) {
    const ms = await this.repo.findOne({ where: { id } })
    if (!ms) throw new NotFoundException('纪念日不存在')
    this.assertAccess(ms, user)

    const medias = await this.getVisibleMedias(user)
    const items = medias.filter((m) => isMediaNearMilestone(m, ms.milestoneDate, ms.repeatYearly))
    return {
      milestone: {
        ...ms,
        ...computeMilestoneCountdown(ms.milestoneDate, ms.repeatYearly),
      },
      total: items.length,
      items,
    }
  }

  async create(dto: CreateMilestoneDto, user: ScopeUser) {
    const entity = this.repo.create({
      familyId: user.familyId || null,
      createdBy: user.sub,
      title: dto.title.trim(),
      milestoneDate: dto.milestoneDate,
      kind: dto.kind || 'anniversary',
      repeatYearly: dto.repeatYearly ?? true,
      note: dto.note?.trim() || null,
      coverMediaId: dto.coverMediaId || null,
    })
    const saved = await this.repo.save(entity)
    return {
      ...saved,
      ...computeMilestoneCountdown(saved.milestoneDate, saved.repeatYearly),
      matchedCount: 0,
      coverPath: '',
    }
  }

  async update(id: string, dto: UpdateMilestoneDto, user: ScopeUser) {
    const ms = await this.repo.findOne({ where: { id } })
    if (!ms) throw new NotFoundException('纪念日不存在')
    this.assertAccess(ms, user)

    const patch: Partial<FamilyMilestone> = {}
    if (dto.title !== undefined) patch.title = dto.title.trim()
    if (dto.milestoneDate !== undefined) patch.milestoneDate = dto.milestoneDate
    if (dto.kind !== undefined) patch.kind = dto.kind
    if (dto.repeatYearly !== undefined) patch.repeatYearly = dto.repeatYearly
    if (dto.note !== undefined) patch.note = dto.note ? dto.note.trim() : null
    if (dto.coverMediaId !== undefined) patch.coverMediaId = dto.coverMediaId || null

    await this.repo.update({ id: ms.id }, patch)
    const updated = await this.repo.findOneByOrFail({ id: ms.id })
    return {
      ...updated,
      ...computeMilestoneCountdown(updated.milestoneDate, updated.repeatYearly),
    }
  }

  async remove(id: string, user: ScopeUser) {
    const ms = await this.repo.findOne({ where: { id } })
    if (!ms) return { deleted: true }
    this.assertAccess(ms, user)
    await this.repo.delete({ id: ms.id })
    return { deleted: true }
  }
}
