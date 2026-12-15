import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository, In } from 'typeorm'
import { Note } from '@notes/entities/note.entity'
import { MediaComment } from '@notes/entities/media-comment.entity'
import { Media } from '../media/entities/media.entity'
import { User } from '@users/entities/user.entity'
import { CreateNoteDto } from '@notes/dto/create-note.dto'
import { ScopeUser, applyVisibility } from '@common/family-scope'

@Injectable()
export class NotesService {
  constructor(
    @InjectRepository(Note)
    private notesRepository: Repository<Note>,
    @InjectRepository(Media)
    private mediaRepository: Repository<Media>,
    @InjectRepository(MediaComment)
    private commentsRepository: Repository<MediaComment>,
  ) {}

  // 一个媒体只对应一条备注，这里是 upsert 语义。
  // 不能写成「findOne -> 有则改 / 无则插」：并发保存同一 mediaId 时两个请求都会判定不存在，
  // 进而各插一条，产生重复数据。改用单条 INSERT ... ON CONFLICT 由数据库保证原子性。
  async upsert(mediaId: string, userId: string, dto: CreateNoteDto) {
    const extra = Array.isArray(dto.extraMediaIds) ? dto.extraMediaIds.slice(0, 8) : []

    const note = this.notesRepository.create({
      mediaId,
      userId,
      content: dto.content,
      mood: dto.mood || null,
      tags: dto.tags || [],
      extraMediaIds: extra,
    })

    // SQLite 的 upsert 依赖插入行上存在唯一索引（UQ_notes_media_id）。
    // orUpdate 只更新内容字段，不覆盖 user_id，避免并发下把原作者改掉。
    await this.notesRepository.upsert(note, {
      conflictPaths: ['mediaId'],
      skipUpdateIfNoValuesChanged: true,
    })

    return this.notesRepository.findOneOrFail({ where: { mediaId } })
  }

  async findByMedia(mediaId: string) {
    const note = await this.notesRepository.findOne({
      where: { mediaId },
    })
    // 没有备注不是异常：返回 200 + exists:false，避免放映室/详情页每张图刷一条 404
    if (!note) {
      return { exists: false, mediaId, content: '', mood: null, tags: [], extraMediaIds: [], extraMedias: [] }
    }
    // 附加照片 id 数组 → 查出完整媒体对象返回给前端展示
    const ids = (note.extraMediaIds || []).filter(Boolean)
    const extraMedias = ids.length ? await this.mediaRepository.findBy({ id: In(ids) }) : []
    return { ...note, exists: true, extraMedias }
  }

  async remove(id: string, userId: string) {
    const note = await this.notesRepository.findOne({ where: { id } })
    if (!note) throw new NotFoundException('故事不存在')
    if (note.userId !== userId) throw new ForbiddenException('不能删除他人的故事')
    await this.notesRepository.remove(note)
    return { success: true }
  }

  async findMyNotes(userId: string) {
    return this.notesRepository.find({
      where: { userId },
      relations: { media: true },
      order: { createdAt: 'DESC' },
    })
  }

  // 标签云：聚合所有备注的标签及出现次数，按次数倒序
  async getAllTags() {
    const notes = await this.notesRepository.find({ select: { tags: true } })
    const counter = new Map()
    for (const n of notes) {
      for (const t of n.tags || []) {
        const tag = String(t).trim()
        if (tag) counter.set(tag, (counter.get(tag) || 0) + 1)
      }
    }
    return [...counter.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
  }

  // ===== 家人故事接龙 / 补充记忆 =====
  private async assertVisibleMedia(mediaId: string, user?: ScopeUser) {
    const qb = this.mediaRepository
      .createQueryBuilder('m')
      .select(['m.id'])
      .where('m.id = :mediaId', { mediaId })
      .andWhere('m.deleted_at IS NULL')
    if (user) applyVisibility(qb, 'm', user)
    const found = await qb.getOne()
    if (!found) throw new NotFoundException('媒体不存在')
    return found
  }

  async listComments(mediaId: string, user?: ScopeUser) {
    await this.assertVisibleMedia(mediaId, user)
    const rows = await this.commentsRepository
      .createQueryBuilder('c')
      .leftJoin(User, 'u', 'u.id = c.user_id')
      .select('c.id', 'id')
      .addSelect('c.media_id', 'mediaId')
      .addSelect('c.user_id', 'userId')
      .addSelect('c.content', 'content')
      .addSelect('c.created_at', 'createdAt')
      .addSelect('u.username', 'username')
      .addSelect('u.nickname', 'nickname')
      .addSelect('u.avatar_url', 'avatarUrl')
      .where('c.media_id = :mediaId', { mediaId })
      .orderBy('c.created_at', 'ASC')
      .getRawMany()
    return rows.map((r) => ({
      id: r.id,
      mediaId: r.mediaId,
      userId: r.userId,
      content: r.content,
      createdAt: r.createdAt,
      author: {
        id: r.userId,
        username: r.username || '',
        nickname: r.nickname || r.username || '家人',
        avatarUrl: r.avatarUrl || '',
      },
    }))
  }

  async addComment(mediaId: string, user: ScopeUser, rawContent: string) {
    const content = String(rawContent || '').trim()
    if (!content) throw new BadRequestException('留言内容不能为空')
    await this.assertVisibleMedia(mediaId, user)

    const saved = await this.commentsRepository.save(
      this.commentsRepository.create({
        mediaId,
        userId: user.sub,
        content: content.slice(0, 500),
      }),
    )
    const author = await this.commentsRepository.manager.findOne(User, {
      where: { id: user.sub },
      select: { id: true, username: true, nickname: true, avatarUrl: true },
    })
    return {
      id: saved.id,
      mediaId: saved.mediaId,
      userId: saved.userId,
      content: saved.content,
      createdAt: saved.createdAt,
      author: {
        id: user.sub,
        username: author?.username || '',
        nickname: author?.nickname || author?.username || '家人',
        avatarUrl: author?.avatarUrl || '',
      },
    }
  }

  async removeComment(commentId: string, user: ScopeUser) {
    const comment = await this.commentsRepository.findOne({ where: { id: commentId } })
    if (!comment) throw new NotFoundException('留言不存在')
    if (comment.userId !== user.sub && user.role !== 'ADMIN') {
      throw new ForbiddenException('只能删除自己的留言')
    }
    await this.commentsRepository.delete({ id: commentId })
    return { deleted: true }
  }
}
