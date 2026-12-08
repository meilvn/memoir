import { Controller, Get, Post, Patch, Delete, Body, Param } from '@nestjs/common'
import { FamiliesService } from './families.service'
import { CreateFamilyDto, UpdateFamilyDto, AddMemberDto } from './dto/family.dto'
import { Roles } from '@common/decorators/roles.decorator'
import { AuditLog } from '@common/decorators/audit-log.decorator'
import { CurrentUser } from '@common/decorators/current-user.decorator'

/** 家庭组管理，全部接口仅管理员可用 */
@Controller('families')
@Roles('ADMIN')
export class FamiliesController {
  constructor(private readonly familiesService: FamiliesService) {}

  @Get()
  findAll() {
    return this.familiesService.findAll()
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.familiesService.findOne(id)
  }

  @Get(':id/members')
  listMembers(@Param('id') id: string) {
    return this.familiesService.listMembers(id)
  }

  @Post()
  @AuditLog('family', 'create')
  create(@Body() dto: CreateFamilyDto, @CurrentUser() user: any) {
    return this.familiesService.create(dto, user.sub)
  }

  @Patch(':id')
  @AuditLog('family', 'update')
  update(@Param('id') id: string, @Body() dto: UpdateFamilyDto) {
    return this.familiesService.update(id, dto)
  }

  @Post(':id/members')
  @AuditLog('family', 'add_member')
  addMember(@Param('id') id: string, @Body() dto: AddMemberDto) {
    return this.familiesService.addMember(id, dto.userId)
  }

  @Delete(':id/members/:userId')
  @AuditLog('family', 'remove_member')
  removeMember(@Param('id') id: string, @Param('userId') userId: string) {
    return this.familiesService.removeMember(id, userId)
  }

  @Delete(':id')
  @AuditLog('family', 'delete')
  remove(@Param('id') id: string) {
    return this.familiesService.remove(id)
  }
}
