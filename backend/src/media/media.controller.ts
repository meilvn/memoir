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
  Res,
} from '@nestjs/common'
import type { Response } from 'express'
import { FileInterceptor } from '@nestjs/platform-express'
import { MediaService } from '@media/media.service'
import { CurrentUser } from '@common/decorators/current-user.decorator'
import { AuditLog } from '@common/decorators/audit-log.decorator'
import { QueryMediaDto } from '@media/dto/query-media.dto'
import { SetFavoriteDto } from '@media/dto/set-favorite.dto'
import { ExportMediaDto } from '@media/dto/export-media.dto'
import {
  UpdateMediaMetadataDto,
  BatchUpdateMediaMetadataDto,
} from '@media/dto/update-media-metadata.dto'

@Controller('media')
export class MediaController {
  constructor(private mediaService: MediaService) {}

  @Post('upload')
  @AuditLog('media', 'upload')
  @UseInterceptors(FileInterceptor('file'))
  upload(
    @UploadedFile() file: Express.Multer.File,
    @Query('force') force: string,
    @Body('lastModified') lastModified: string,
    @CurrentUser() user: any,
  ) {
    return this.mediaService.upload(file, user, {
      force: force === 'true' || force === '1',
      lastModified,
    })
  }

  // 打包导出 ZIP（原图 + stories.md + metadata.json）
  @Post('export')
  @AuditLog('media', 'export_zip')
  async exportZip(
    @Body() dto: ExportMediaDto,
    @CurrentUser() user: any,
    @Res() res: Response,
  ) {
    const { filename, buffer } = await this.mediaService.exportZip(dto || {}, user)
    res.setHeader('Content-Type', 'application/zip')
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
    res.setHeader('Content-Length', String(buffer.length))
    res.send(buffer)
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

  // 年度回忆报告：必须定义在 @Get(':id') 之前
  @Get('year-review')
  getYearReview(@Query('year') year: string, @CurrentUser() user: any) {
    const parsed = year ? Number(year) : undefined
    return this.mediaService.getYearReview(parsed, user)
  }

  // 全局快速检索（Cmd+K）：必须定义在 @Get(':id') 之前
  @Get('quick-search')
  quickSearch(@Query('q') q: string, @CurrentUser() user: any) {
    return this.mediaService.quickSearch(q || '', user)
  }

  // 家庭足迹聚合（支持 ?year=2025 按年份筛选轨迹）：必须定义在 @Get(':id') 之前
  @Get('places')
  getPlaces(@Query('year') year: string, @CurrentUser() user: any) {
    const parsedYear = year ? Number(year) : undefined
    return this.mediaService.getPlaces(
      user,
      parsedYear && Number.isInteger(parsedYear) ? parsedYear : undefined,
    )
  }

  // 随机照片（首页轮播池）。必须定义在 @Get(':id') 之前，
  // 否则 "random" 会被当成 id 命中通配路由。
  @Get('random')
  getRandom(@Query('limit') limit: string, @CurrentUser() user: any) {
    return this.mediaService.randomPick(Number(limit) || 20, user)
  }

  // 回收站：必须定义在 @Get(':id') / @Delete(':id') 之前
  @Get('trash')
  getTrash(
    @Query('page') page: string,
    @Query('limit') limit: string,
    @CurrentUser() user: any,
  ) {
    return this.mediaService.findTrash(user, Number(page) || 1, Number(limit) || 50)
  }

  @Delete('trash')
  @AuditLog('media', 'empty_trash')
  emptyTrash(@CurrentUser() user: any) {
    return this.mediaService.emptyTrash(user)
  }

  // 批量补录拍摄日期与城市（必须定义在 :id 动态路由之前）
  @Patch('batch-metadata')
  @AuditLog('media', 'batch_update_metadata')
  batchUpdateMetadata(@Body() dto: BatchUpdateMediaMetadataDto, @CurrentUser() user: any) {
    return this.mediaService.batchUpdateMetadata(dto, user)
  }

  @Get(':id')
  findOne(@Param('id') id: string, @CurrentUser() user: any) {
    return this.mediaService.findOne(id, user)
  }

  // 单张补录拍摄日期与地点
  @Patch(':id/metadata')
  @AuditLog('media', 'update_metadata')
  updateMetadata(
    @Param('id') id: string,
    @Body() dto: UpdateMediaMetadataDto,
    @CurrentUser() user: any,
  ) {
    return this.mediaService.updateMetadata(id, dto, user)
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

  @Post(':id/restore')
  @AuditLog('media', 'restore')
  restore(@Param('id') id: string, @CurrentUser() user: any) {
    return this.mediaService.restore(id, user)
  }

  @Delete(':id/permanent')
  @AuditLog('media', 'delete_permanent')
  removePermanent(@Param('id') id: string, @CurrentUser() user: any) {
    return this.mediaService.removePermanent(id, user)
  }

  @Delete(':id')
  @AuditLog('media', 'delete')
  remove(@Param('id') id: string, @CurrentUser() user: any) {
    return this.mediaService.remove(id, user)
  }
}
