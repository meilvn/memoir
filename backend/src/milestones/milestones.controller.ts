import { Controller, Get, Post, Patch, Delete, Param, Body } from '@nestjs/common'
import { MilestonesService } from './milestones.service'
import { CreateMilestoneDto, UpdateMilestoneDto } from './dto/milestone.dto'
import { CurrentUser } from '@common/decorators/current-user.decorator'
import { AuditLog } from '@common/decorators/audit-log.decorator'

@Controller('milestones')
export class MilestonesController {
  constructor(private milestonesService: MilestonesService) {}

  @Get()
  findAll(@CurrentUser() user: any) {
    return this.milestonesService.findAll(user)
  }

  @Post()
  @AuditLog('milestone', 'create')
  create(@Body() dto: CreateMilestoneDto, @CurrentUser() user: any) {
    return this.milestonesService.create(dto, user)
  }

  @Get(':id/media')
  findMedia(@Param('id') id: string, @CurrentUser() user: any) {
    return this.milestonesService.findMedia(id, user)
  }

  @Patch(':id')
  @AuditLog('milestone', 'update')
  update(@Param('id') id: string, @Body() dto: UpdateMilestoneDto, @CurrentUser() user: any) {
    return this.milestonesService.update(id, dto, user)
  }

  @Delete(':id')
  @AuditLog('milestone', 'delete')
  remove(@Param('id') id: string, @CurrentUser() user: any) {
    return this.milestonesService.remove(id, user)
  }
}
