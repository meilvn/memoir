import { Controller, Post, Get, Delete, Body, Param } from '@nestjs/common'
import { NotesService } from '@notes/notes.service'
import { CreateNoteDto } from '@notes/dto/create-note.dto'
import { CreateCommentDto } from '@notes/dto/create-comment.dto'
import { CurrentUser } from '@common/decorators/current-user.decorator'
import { AuditLog } from '@common/decorators/audit-log.decorator'

@Controller('notes')
export class NotesController {
  constructor(private notesService: NotesService) {}

  @Post()
  @AuditLog('note', 'upsert')
  upsert(@CurrentUser() user: any, @Body() dto: CreateNoteDto & { mediaId: string }) {
    return this.notesService.upsert(dto.mediaId, user.sub, dto)
  }

  @Get('my')
  findMy(@CurrentUser() user: any) {
    return this.notesService.findMyNotes(user.sub)
  }

  // 标签云：所有标签及使用次数
  @Get('tags')
  getAllTags() {
    return this.notesService.getAllTags()
  }

  // 家人故事接龙留言（静态前缀 comments/:id 放于 :id 之前）
  @Get(':mediaId/comments')
  listComments(@Param('mediaId') mediaId: string, @CurrentUser() user: any) {
    return this.notesService.listComments(mediaId, user)
  }

  @Post(':mediaId/comments')
  @AuditLog('note', 'add_comment')
  addComment(
    @Param('mediaId') mediaId: string,
    @Body() dto: CreateCommentDto,
    @CurrentUser() user: any,
  ) {
    return this.notesService.addComment(mediaId, user, dto.content)
  }

  @Delete('comments/:id')
  @AuditLog('note', 'delete_comment')
  removeComment(@Param('id') id: string, @CurrentUser() user: any) {
    return this.notesService.removeComment(id, user)
  }

  @Get(':mediaId')
  findByMedia(@Param('mediaId') mediaId: string) {
    return this.notesService.findByMedia(mediaId)
  }

  @Delete(':id')
  @AuditLog('note', 'delete')
  remove(@Param('id') id: string, @CurrentUser() user: any) {
    return this.notesService.remove(id, user.sub)
  }
}
