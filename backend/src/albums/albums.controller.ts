import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
} from '@nestjs/common'
import { AlbumsService } from './albums.service'
import { CreateAlbumDto } from './dto/create-album.dto'
import { UpdateAlbumDto } from './dto/update-album.dto'
import { CurrentUser } from '@common/decorators/current-user.decorator'
import { AuditLog } from '@common/decorators/audit-log.decorator'

@Controller('albums')
export class AlbumsController {
  constructor(private albumsService: AlbumsService) {}

  @Post()
  @AuditLog('album', 'create')
  create(@Body() dto: CreateAlbumDto, @CurrentUser() user: any) {
    return this.albumsService.create(dto, user)
  }

  @Get()
  findAll(@CurrentUser() user: any) {
    return this.albumsService.findAll(user)
  }

  @Get(':id')
  findOne(@Param('id') id: string, @CurrentUser() user: any) {
    return this.albumsService.findOneWithMeta(id, user)
  }

  @Patch(':id')
  @AuditLog('album', 'update')
  update(@Param('id') id: string, @Body() dto: UpdateAlbumDto, @CurrentUser() user: any) {
    return this.albumsService.update(id, dto, user)
  }

  @Delete(':id')
  @AuditLog('album', 'delete')
  remove(@Param('id') id: string, @CurrentUser() user: any) {
    return this.albumsService.remove(id, user)
  }

  @Post(':albumId/media/:mediaId')
  @AuditLog('album', 'add_media')
  addMedia(@Param('albumId') albumId: string, @Param('mediaId') mediaId: string, @CurrentUser() user: any) {
    return this.albumsService.addMedia(albumId, mediaId, user)
  }

  @Delete(':albumId/media/:mediaId')
  @AuditLog('album', 'remove_media')
  removeMedia(@Param('albumId') albumId: string, @Param('mediaId') mediaId: string, @CurrentUser() user: any) {
    return this.albumsService.removeMedia(albumId, mediaId, user)
  }
}
