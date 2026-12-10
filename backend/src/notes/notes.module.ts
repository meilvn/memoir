import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { NotesService } from './notes.service'
import { NotesController } from './notes.controller'
import { Note } from '@notes/entities/note.entity'
import { MediaComment } from '@notes/entities/media-comment.entity'
import { Media } from '../media/entities/media.entity'
@Module({
  imports: [TypeOrmModule.forFeature([Note, MediaComment, Media])],
  providers: [NotesService],
  controllers: [NotesController],
  exports: [NotesService, TypeOrmModule],
})
export class NotesModule {}
