import {
  Controller,
  Post,
  Get,
  Patch,
  Param,
  Delete,
  UploadedFile,
  UseInterceptors,
  Query,
  Body,
} from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import { MediaService } from '@media/media.service'
import { CurrentUser } from '@common/decorators/current-user.decorator'
import { AuditLog } from '@common/decorators/audit-log.decorator'
import { QueryMediaDto } from '@media/dto/query-media.dto'
import { SetFavoriteDto } from '@media/dto/set-favorite.dto'

@Controller('media')
export class MediaController {
  constructor(private mediaService: MediaService) {}

  @Post('upload')
  @AuditLog('media', 'upload')
  @UseInterceptors(FileInterceptor('file'))
  upload(@UploadedFile() file: Express.Multer.File, @CurrentUser() user: any) {
    return this.mediaService.upload(file, user)
  }

  @Get()
  findAll(@Query() dto: QueryMediaDto, @CurrentUser() user: any) {
    return this.mediaService.findAll(dto, user)
  }

  @Get('years')
  getYears(@CurrentUser() user: any) {
    return this.mediaService.getYears(user)
  }

  @Get('on-this-day')
  getOnThisDay(@CurrentUser() user: any) {
    return this.mediaService.getOnThisDay(user)
  }

  @Get('timeline')
  getTimeline(@CurrentUser() user: any) {
    return this.mediaService.getTimeline(user)
  }

  // 统计洞察页数据
  @Get('stats')
  getStats(@CurrentUser() user: any) {
    return this.mediaService.getStats(user)
  }

  // 随机照片（首页轮播池）。必须定义在 @Get(':id') 之前，
  // 否则 "random" 会被当成 id 命中通配路由。
  @Get('random')
  getRandom(@Query('limit') limit: string, @CurrentUser() user: any) {
    return this.mediaService.randomPick(Number(limit) || 20, user)
  }

  @Get(':id')
  findOne(@Param('id') id: string, @CurrentUser() user: any) {
    return this.mediaService.findOne(id, user)
  }

  // 收藏/取消收藏（切换）
  @Patch(':id/favorite')
  @AuditLog('media', 'toggle_favorite')
  toggleFavorite(@Param('id') id: string, @CurrentUser() user: any) {
    return this.mediaService.toggleFavorite(id, user)
  }

  // 显式设置收藏状态（幂等），批量场景使用
  @Patch(':id/favorite/state')
  @AuditLog('media', 'set_favorite')
  setFavorite(@Param('id') id: string, @Body() dto: SetFavoriteDto, @CurrentUser() user: any) {
    return this.mediaService.setFavorite(id, dto.isFavorite, user)
  }

  // 手动重试本地 AI 打标
  @Post(':id/retag')
  @AuditLog('media', 'retag')
  retag(@Param('id') id: string, @CurrentUser() user: any) {
    return this.mediaService.retag(id, user)
  }

  @Delete(':id')
  @AuditLog('media', 'delete')
  remove(@Param('id') id: string, @CurrentUser() user: any) {
    return this.mediaService.remove(id, user)
  }
}
