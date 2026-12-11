import { Controller, Get, Post, Patch, Delete, Param, Body, Query } from '@nestjs/common'
import { PeopleService } from './people.service'
import {
  ScanMediaFacesDto,
  UpdatePersonDto,
  MergePeopleDto,
  AssignPersonToMediaDto,
} from './dto/people.dto'
import { CurrentUser } from '@common/decorators/current-user.decorator'
import { AuditLog } from '@common/decorators/audit-log.decorator'

@Controller('people')
export class PeopleController {
  constructor(private peopleService: PeopleService) {}

  @Get()
  listPeople(@Query('includeHidden') includeHidden: string, @CurrentUser() user: any) {
    return this.peopleService.listPeople(user, includeHidden === 'true' || includeHidden === '1')
  }

  // 静态路由必须在 :id 之前
  @Get('unscanned')
  getUnscanned(@Query('limit') limit: string, @CurrentUser() user: any) {
    return this.peopleService.getUnscannedPhotos(user, Number(limit) || 40)
  }

  @Post('merge')
  @AuditLog('people', 'merge')
  merge(@Body() dto: MergePeopleDto, @CurrentUser() user: any) {
    return this.peopleService.mergePeople(dto, user)
  }

  @Post('scan/:mediaId')
  saveScan(
    @Param('mediaId') mediaId: string,
    @Body() dto: ScanMediaFacesDto,
    @CurrentUser() user: any,
  ) {
    return this.peopleService.saveScanResult(mediaId, dto, user)
  }

  @Get('media/:mediaId')
  getMediaPeople(@Param('mediaId') mediaId: string, @CurrentUser() user: any) {
    return this.peopleService.getMediaPeople(mediaId, user)
  }

  @Post('media/:mediaId/assign')
  @AuditLog('people', 'assign')
  assignPerson(
    @Param('mediaId') mediaId: string,
    @Body() dto: AssignPersonToMediaDto,
    @CurrentUser() user: any,
  ) {
    return this.peopleService.assignPersonToMedia(mediaId, dto, user)
  }

  @Delete('media/:mediaId/person/:personId')
  @AuditLog('people', 'unassign')
  removePersonFromMedia(
    @Param('mediaId') mediaId: string,
    @Param('personId') personId: string,
    @CurrentUser() user: any,
  ) {
    return this.peopleService.removePersonFromMedia(mediaId, personId, user)
  }

  @Get(':id')
  getPerson(@Param('id') id: string, @CurrentUser() user: any) {
    return this.peopleService.getPersonDetail(id, user)
  }

  @Patch(':id')
  @AuditLog('people', 'update')
  updatePerson(
    @Param('id') id: string,
    @Body() dto: UpdatePersonDto,
    @CurrentUser() user: any,
  ) {
    return this.peopleService.updatePerson(id, dto, user)
  }

  @Delete(':id')
  @AuditLog('people', 'delete')
  removePerson(@Param('id') id: string, @CurrentUser() user: any) {
    return this.peopleService.removePerson(id, user)
  }
}
