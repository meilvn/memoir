import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository, DataSource, In } from 'typeorm'
import { Person, FaceBox } from './entities/person.entity'
import { MediaFace } from './entities/media-face.entity'
import { Media } from '@media/entities/media.entity'
import { ScopeUser, applyVisibility } from '@common/family-scope'
import {
  ScanMediaFacesDto,
  UpdatePersonDto,
  MergePeopleDto,
  AssignPersonToMediaDto,
} from './dto/people.dto'

/** face-api 128 维特征向量的同人匹配阈值（严格且兼顾跨光线/表情） */
export const FACE_MATCH_THRESHOLD = 0.52

export function euclideanDistance(a: number[], b: number[]): number {
  if (!a?.length || !b?.length || a.length !== b.length) return Number.POSITIVE_INFINITY
  let sum = 0
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i]
    sum += d * d
  }
  return Math.sqrt(sum)
}

function roundDescriptor(vec: number[]): number[] {
  return vec.map((v) => Math.round(v * 10000) / 10000)
}

function averageDescriptors(vectors: number[][]): number[] | null {
  const valid = vectors.filter((v) => Array.isArray(v) && v.length > 0)
  if (!valid.length) return null
  const dim = valid[0].length
  const acc = new Array<number>(dim).fill(0)
  let count = 0
  for (const v of valid) {
    if (v.length !== dim) continue
    for (let i = 0; i < dim; i++) acc[i] += v[i]
    count++
  }
  if (!count) return null
  return acc.map((s) => Math.round((s / count) * 10000) / 10000)
}

@Injectable()
export class PeopleService {
  constructor(
    @InjectRepository(Person) private personRepo: Repository<Person>,
    @InjectRepository(MediaFace) private faceRepo: Repository<MediaFace>,
    @InjectRepository(Media) private mediaRepo: Repository<Media>,
    private dataSource: DataSource,
  ) {}

  private scopeQueryPeople(user: ScopeUser, includeHidden = false) {
    const qb = this.personRepo.createQueryBuilder('p')
    if (user.role !== 'ADMIN') {
      if (user.familyId) {
        qb.where('(p.family_id = :fid OR (p.family_id IS NULL AND p.owner_id = :uid))', {
          fid: user.familyId,
          uid: user.sub,
        })
      } else {
        qb.where('p.family_id IS NULL AND p.owner_id = :uid', { uid: user.sub })
      }
    }
    if (!includeHidden) {
      qb.andWhere('p.is_hidden = 0')
    }
    return qb
  }

  private assertPersonAccess(person: Person, user: ScopeUser) {
    if (user.role === 'ADMIN') return
    if (person.familyId && user.familyId && person.familyId === user.familyId) return
    if (!person.familyId && person.ownerId === user.sub) return
    throw new ForbiddenException('无权操作该人物分组')
  }

  private async assertVisibleMedia(mediaId: string, user: ScopeUser) {
    const qb = this.mediaRepo
      .createQueryBuilder('m')
      .where('m.id = :mediaId', { mediaId })
      .andWhere('m.deleted_at IS NULL')
    applyVisibility(qb, 'm', user)
    const found = await qb.getOne()
    if (!found) throw new NotFoundException('媒体不存在')
    return found
  }

  /** 人物墙总览 + 待扫描统计 */
  async listPeople(user: ScopeUser, includeHidden = false) {
    const people = await this.scopeQueryPeople(user, includeHidden).getMany()

    // 统计可见未删除照片总数 & 待扫描数量
    const totalQb = this.mediaRepo
      .createQueryBuilder('m')
      .where('m.deleted_at IS NULL')
      .andWhere("m.media_type = 'PHOTO'")
    applyVisibility(totalQb, 'm', user)
    const totalPhotos = await totalQb.getCount()

    const unscannedQb = this.mediaRepo
      .createQueryBuilder('m')
      .where('m.deleted_at IS NULL')
      .andWhere("m.media_type = 'PHOTO'")
      .andWhere('m.face_scanned_at IS NULL')
    applyVisibility(unscannedQb, 'm', user)
    const unscannedCount = await unscannedQb.getCount()

    if (!people.length) {
      return {
        people: [],
        totalPhotos,
        scannedPhotos: Math.max(0, totalPhotos - unscannedCount),
        unscannedCount,
      }
    }

    // 统计每个人物关联的可见未删除照片数
    const personIds = people.map((p) => p.id)
    const countQb = this.faceRepo
      .createQueryBuilder('f')
      .innerJoin(Media, 'm', 'm.id = f.media_id AND m.deleted_at IS NULL')
      .select('f.person_id', 'personId')
      .addSelect('COUNT(DISTINCT f.media_id)', 'photoCount')
      .addSelect('MAX(m.taken_at)', 'latestAt')
      .where('f.person_id IN (:...personIds)', { personIds })
      .groupBy('f.person_id')
    applyVisibility(countQb, 'm', user)
    const countRows = await countQb.getRawMany()
    const countMap = new Map(
      countRows.map((r) => [r.personId, { count: Number(r.photoCount) || 0, latestAt: r.latestAt }]),
    )

    // 批量查封面图缩略图路径
    const coverIds = [...new Set(people.map((p) => p.coverMediaId).filter(Boolean) as string[])]
    const coverMedias = coverIds.length
      ? await this.mediaRepo.find({
          where: { id: In(coverIds) },
          select: { id: true, thumbnailPath: true, thumbnails: true, deletedAt: true },
        })
      : []
    const coverMap = new Map(
      coverMedias
        .filter((m) => !m.deletedAt)
        .map((m) => [m.id, m.thumbnails?.s400 || m.thumbnailPath || '']),
    )

    // 若原封面被删或缺失，自动为有照片的人物找一张替补封面
    const result = []
    for (const p of people) {
      const stat = countMap.get(p.id) || { count: 0, latestAt: null }
      // 隐藏未命名且照片数为 0 的孤立自动聚类
      if (!p.name && stat.count === 0) continue

      let coverPath = p.coverMediaId ? coverMap.get(p.coverMediaId) || '' : ''
      let coverBox: FaceBox | null = p.coverBox || null
      if (!coverPath && stat.count > 0) {
        const fallbackFace = await this.faceRepo
          .createQueryBuilder('f')
          .innerJoinAndSelect('f.media', 'm', 'm.deleted_at IS NULL')
          .where('f.person_id = :pid', { pid: p.id })
          .orderBy('m.taken_at', 'DESC')
          .getOne()
        if (fallbackFace?.media) {
          coverPath = fallbackFace.media.thumbnails?.s400 || fallbackFace.media.thumbnailPath || ''
          coverBox = fallbackFace.box || null
        }
      }

      result.push({
        id: p.id,
        name: p.name,
        isHidden: p.isHidden,
        photoCount: stat.count,
        latestAt: stat.latestAt,
        coverMediaId: p.coverMediaId,
        coverPath,
        coverBox,
        createdAt: p.createdAt,
      })
    }

    // 已命名人物优先，其次按照片数量倒序
    result.sort((a, b) => {
      const aNamed = a.name ? 1 : 0
      const bNamed = b.name ? 1 : 0
      if (aNamed !== bNamed) return bNamed - aNamed
      return b.photoCount - a.photoCount
    })

    return {
      people: result,
      totalPhotos,
      scannedPhotos: Math.max(0, totalPhotos - unscannedCount),
      unscannedCount,
    }
  }

  /** 拉取待扫描的照片队列（支持增量扫描） */
  async getUnscannedPhotos(user: ScopeUser, limit = 40) {
    const safeLimit = Math.min(Math.max(Number(limit) || 40, 1), 100)
    const qb = this.mediaRepo
      .createQueryBuilder('m')
      .select(['m.id', 'm.filename', 'm.thumbnailPath', 'm.thumbnails', 'm.originalPath', 'm.takenAt'])
      .where('m.deleted_at IS NULL')
      .andWhere("m.media_type = 'PHOTO'")
      .andWhere('m.face_scanned_at IS NULL')
      .orderBy('m.taken_at', 'DESC')
      .take(safeLimit)
    applyVisibility(qb, 'm', user)
    const [items, remaining] = await qb.getManyAndCount()
    return { items, remaining }
  }

  /** 保存单张照片的离线人脸识别结果并自动聚类归人 */
  async saveScanResult(mediaId: string, dto: ScanMediaFacesDto, user: ScopeUser) {
    const media = await this.assertVisibleMedia(mediaId, user)

    // 同家庭组（或本人）已有人物聚类池（含已命名和未命名，不含已隐藏路人也能匹配避免重复建组）
    const existingPeople = await this.scopeQueryPeople(user, true).getMany()

    // 预加载每个已有 cluster 的自动特征数用于增量更新均值
    const countRows = existingPeople.length
      ? await this.faceRepo
          .createQueryBuilder('f')
          .select('f.person_id', 'personId')
          .addSelect('COUNT(*)', 'cnt')
          .where('f.person_id IN (:...ids)', { ids: existingPeople.map((p) => p.id) })
          .andWhere("f.source = 'auto'")
          .groupBy('f.person_id')
          .getRawMany()
      : []
    const clusterCounts = new Map(countRows.map((r) => [r.personId, Number(r.cnt) || 0]))

    // 清除旧的 auto 识别结果（保留用户 manual 手动补标）
    await this.faceRepo.delete({ mediaId: media.id, source: 'auto' })

    const usedInPhoto = new Set<string>()
    let matchedCount = 0
    let newClusters = 0
    const savedFaces: Array<{ id: string; personId: string; personName: string; box: FaceBox | null }> = []

    for (const rawFace of dto.faces || []) {
      const desc = roundDescriptor(rawFace.descriptor)
      let bestPerson: Person | null = null
      let bestDist = FACE_MATCH_THRESHOLD

      for (const candidate of existingPeople) {
        if (usedInPhoto.has(candidate.id)) continue
        if (!candidate.avgDescriptor?.length) continue
        const dist = euclideanDistance(desc, candidate.avgDescriptor)
        if (dist < bestDist) {
          bestDist = dist
          bestPerson = candidate
        }
      }

      if (bestPerson) {
        matchedCount++
        usedInPhoto.add(bestPerson.id)
        const prevCount = clusterCounts.get(bestPerson.id) || 1
        const nextAvg = bestPerson.avgDescriptor!.map(
          (val, idx) => Math.round(((val * prevCount + desc[idx]) / (prevCount + 1)) * 10000) / 10000,
        )
        bestPerson.avgDescriptor = nextAvg
        clusterCounts.set(bestPerson.id, prevCount + 1)
        const patch: Partial<Person> = { avgDescriptor: nextAvg }
        if (!bestPerson.coverMediaId) {
          patch.coverMediaId = media.id
          patch.coverBox = rawFace.box
          bestPerson.coverMediaId = media.id
          bestPerson.coverBox = rawFace.box
        }
        await this.personRepo.update({ id: bestPerson.id }, patch)
      } else {
        newClusters++
        const created = await this.personRepo.save(
          this.personRepo.create({
            familyId: media.familyId || user.familyId || null,
            ownerId: user.sub,
            name: '',
            coverMediaId: media.id,
            coverBox: rawFace.box,
            avgDescriptor: desc,
            isHidden: false,
          }),
        )
        bestPerson = created
        existingPeople.push(created)
        clusterCounts.set(created.id, 1)
        usedInPhoto.add(created.id)
      }

      const faceRow = await this.faceRepo.save(
        this.faceRepo.create({
          mediaId: media.id,
          personId: bestPerson.id,
          box: rawFace.box,
          descriptor: desc,
          confidence: rawFace.confidence ?? null,
          source: 'auto',
        }),
      )
      savedFaces.push({
        id: faceRow.id,
        personId: bestPerson.id,
        personName: bestPerson.name,
        box: faceRow.box,
      })
    }

    await this.mediaRepo.update({ id: media.id }, { faceScannedAt: new Date() })

    return {
      mediaId: media.id,
      detected: (dto.faces || []).length,
      matchedCount,
      newClusters,
      faces: savedFaces,
    }
  }

  /** 查看单个人物详情与出镜照片 */
  async getPersonDetail(id: string, user: ScopeUser) {
    const person = await this.personRepo.findOne({ where: { id } })
    if (!person) throw new NotFoundException('人物不存在')
    this.assertPersonAccess(person, user)

    const qb = this.mediaRepo
      .createQueryBuilder('m')
      .innerJoin(MediaFace, 'f', 'f.media_id = m.id AND f.person_id = :pid', { pid: person.id })
      .where('m.deleted_at IS NULL')
      .orderBy('m.taken_at', 'DESC')
      .distinct(true)
    applyVisibility(qb, 'm', user)
    const items = await qb.getMany()

    let coverPath = ''
    if (person.coverMediaId) {
      const cover = items.find((m) => m.id === person.coverMediaId)
      if (cover) coverPath = cover.thumbnails?.s400 || cover.thumbnailPath || ''
    }
    if (!coverPath && items[0]) {
      coverPath = items[0].thumbnails?.s400 || items[0].thumbnailPath || ''
    }

    return {
      person: {
        id: person.id,
        name: person.name,
        isHidden: person.isHidden,
        coverMediaId: person.coverMediaId,
        coverBox: person.coverBox,
        coverPath,
        photoCount: items.length,
      },
      total: items.length,
      items,
    }
  }

  /** 重命名人物或隐藏/恢复路人 */
  async updatePerson(id: string, dto: UpdatePersonDto, user: ScopeUser) {
    const person = await this.personRepo.findOne({ where: { id } })
    if (!person) throw new NotFoundException('人物不存在')
    this.assertPersonAccess(person, user)

    const patch: Partial<Person> = {}
    if (dto.name !== undefined) patch.name = dto.name.trim()
    if (dto.isHidden !== undefined) patch.isHidden = dto.isHidden

    await this.personRepo.update({ id: person.id }, patch)
    return this.personRepo.findOneByOrFail({ id: person.id })
  }

  /** 删除人物分组（保留照片，仅解除出镜关联） */
  async removePerson(id: string, user: ScopeUser) {
    const person = await this.personRepo.findOne({ where: { id } })
    if (!person) return { deleted: true }
    this.assertPersonAccess(person, user)
    await this.personRepo.delete({ id: person.id })
    return { deleted: true }
  }

  /** 合并多个相似人物分组到目标人物（如童年与现在、或同人不同角度） */
  async mergePeople(dto: MergePeopleDto, user: ScopeUser) {
    const sourceIds = [...new Set(dto.sourceIds)].filter((id) => id !== dto.targetId)
    if (!sourceIds.length) {
      throw new BadRequestException('请至少选择一个要合并的来源人物')
    }

    const target = await this.personRepo.findOne({ where: { id: dto.targetId } })
    if (!target) throw new NotFoundException('目标人物不存在')
    this.assertPersonAccess(target, user)

    const sources = await this.personRepo.findBy({ id: In(sourceIds) })
    for (const s of sources) this.assertPersonAccess(s, user)
    if (!sources.length) throw new NotFoundException('来源人物不存在')

    await this.dataSource.transaction(async (tx) => {
      await tx
        .createQueryBuilder()
        .update(MediaFace)
        .set({ personId: target.id })
        .where('person_id IN (:...sourceIds)', { sourceIds: sources.map((s) => s.id) })
        .execute()

      // 若目标未命名但来源有名字，继承首个非空名字
      let nextName = target.name
      if (!nextName) {
        const namedSource = sources.find((s) => s.name?.trim())
        if (namedSource) nextName = namedSource.name.trim()
      }

      // 重新计算目标人物的均值特征向量
      const allAutoFaces = await tx.find(MediaFace, {
        where: { personId: target.id, source: 'auto' },
        select: { descriptor: true, mediaId: true, box: true },
      })
      const nextAvg = averageDescriptors(
        allAutoFaces.map((f) => f.descriptor).filter(Boolean) as number[][],
      )

      const patch: Partial<Person> = {
        name: nextName,
        isHidden: false,
        avgDescriptor: nextAvg ?? target.avgDescriptor,
      }
      if (!target.coverMediaId) {
        const fallback = sources.find((s) => s.coverMediaId)
        if (fallback) {
          patch.coverMediaId = fallback.coverMediaId
          patch.coverBox = fallback.coverBox
        }
      }

      await tx.update(Person, { id: target.id }, patch)
      await tx.delete(Person, { id: In(sources.map((s) => s.id)) })
    })

    return this.getPersonDetail(target.id, user)
  }

  /** 获取某张照片的出镜人物列表 */
  async getMediaPeople(mediaId: string, user: ScopeUser) {
    await this.assertVisibleMedia(mediaId, user)
    const faces = await this.faceRepo.find({
      where: { mediaId },
      relations: { person: true },
      order: { createdAt: 'ASC' },
    })

    const seen = new Set<string>()
    const list = []
    for (const f of faces) {
      if (!f.person || f.person.isHidden || seen.has(f.person.id)) continue
      seen.add(f.person.id)
      list.push({
        id: f.person.id,
        name: f.person.name,
        source: f.source,
        box: f.box,
      })
    }
    return list
  }

  /** 手动补标照片出镜人物（适用于背影/侧脸等模型未检出场景） */
  async assignPersonToMedia(mediaId: string, dto: AssignPersonToMediaDto, user: ScopeUser) {
    const media = await this.assertVisibleMedia(mediaId, user)
    let person: Person | null = null

    if (dto.personId) {
      person = await this.personRepo.findOne({ where: { id: dto.personId } })
      if (!person) throw new NotFoundException('人物不存在')
      this.assertPersonAccess(person, user)
    } else if (dto.name?.trim()) {
      const cleanName = dto.name.trim()
      const candidates = await this.scopeQueryPeople(user, true).getMany()
      person = candidates.find((p) => p.name.toLowerCase() === cleanName.toLowerCase()) || null
      if (!person) {
        person = await this.personRepo.save(
          this.personRepo.create({
            familyId: media.familyId || user.familyId || null,
            ownerId: user.sub,
            name: cleanName,
            coverMediaId: media.id,
            coverBox: null,
            avgDescriptor: null,
            isHidden: false,
          }),
        )
      } else if (person.isHidden) {
        await this.personRepo.update({ id: person.id }, { isHidden: false })
      }
    } else {
      throw new BadRequestException('请指定已有家人或输入家人称呼')
    }

    const exists = await this.faceRepo.findOne({ where: { mediaId: media.id, personId: person.id } })
    if (!exists) {
      await this.faceRepo.save(
        this.faceRepo.create({
          mediaId: media.id,
          personId: person.id,
          box: null,
          descriptor: null,
          confidence: null,
          source: 'manual',
        }),
      )
    }

    return this.getMediaPeople(media.id, user)
  }

  /** 移除照片上的某个人物标记 */
  async removePersonFromMedia(mediaId: string, personId: string, user: ScopeUser) {
    await this.assertVisibleMedia(mediaId, user)
    await this.faceRepo.delete({ mediaId, personId })
    return this.getMediaPeople(mediaId, user)
  }
}
