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
} from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import { MediaService } from '@media/media.service'
import { CurrentUser } from '@common/decorators/current-user.decorator'
import { AuditLog } from '@common/decorators/audit-log.decorator'
import { QueryMediaDto } from '@media/dto/query-media.dto'

@Controller('media')
export class MediaController {
  constructor(private mediaService: MediaService) {}

  @Post('upload')
  @AuditLog('media', 'upload')
  @UseInterceptors(FileInterceptor('file'))
  upload(@UploadedFile() file: Express.Multer.File, @CurrentUser() user: any) {
    return this.mediaService.upload(file, user.sub)
  }

  @Get()
  findAll(@Query() dto: QueryMediaDto, @CurrentUser() user: any) {
    // 必须传 userId：albumId 过滤需要做归属校验，否则可越权读取他人私有相册
    return this.mediaService.findAll(dto, user?.sub)
  }

  @Get('years')
  getYears() {
    return this.mediaService.getYears()
  }

  @Get('on-this-day')
  getOnThisDay() {
    return this.mediaService.getOnThisDay()
  }

  @Get('timeline')
  getTimeline() {
    return this.mediaService.getTimeline()
  }

  // 统计洞察页数据
  @Get('stats')
  getStats() {
    return this.mediaService.getStats()
  }

  // 随机照片（首页轮播池）。必须定义在 @Get(':id') 之前，
  // 否则 "random" 会被当成 id 命中通配路由。
  @Get('random')
  getRandom(@Query('limit') limit?: string) {
    return this.mediaService.randomPick(Number(limit) || 20)
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.mediaService.findOne(id)
  }

  // 收藏/取消收藏（切换）
  @Patch(':id/favorite')
  @AuditLog('media', 'toggle_favorite')
  toggleFavorite(@Param('id') id: string) {
    return this.mediaService.toggleFavorite(id)
  }

  @Delete(':id')
  @AuditLog('media', 'delete')
  remove(@Param('id') id: string) {
    return this.mediaService.remove(id)
  }
}
