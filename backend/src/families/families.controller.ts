import { Controller, Get, Post, Patch, Delete, Body, Param } from '@nestjs/common'
import { FamiliesService } from './families.service'
import { CreateFamilyDto, UpdateFamilyDto, AddMemberDto, JoinFamilyDto } from './dto/family.dto'
import { Roles } from '@common/decorators/roles.decorator'
import { AuditLog } from '@common/decorators/audit-log.decorator'
import { CurrentUser } from '@common/decorators/current-user.decorator'

/** 管理类接口仅管理员；/me 为登录成员只读自己所在的家庭组 */
@Controller('families')
export class FamiliesController {
  constructor(private readonly familiesService: FamiliesService) {}

  @Get('me')
  getMyFamily(@CurrentUser() user: any) {
    return this.familiesService.getMyFamily(user.sub)
  }

  @Post('me/invite')
  @AuditLog('family', 'create_invite')
  createInvite(@CurrentUser() user: any) {
    return this.familiesService.createInvite(user.sub, user.role)
  }

  @Post('join')
  @AuditLog('family', 'join_by_invite')
  joinByInvite(@Body() dto: JoinFamilyDto, @CurrentUser() user: any) {
    return this.familiesService.joinByInviteCode(dto.code, user.sub)
  }

  @Get()
  @Roles('ADMIN')
  findAll() {
    return this.familiesService.findAll()
  }

  /** 普通用户自助创建家庭组：已有家庭组时需先退出 */
  @Post('mine')
  @AuditLog('family', 'create_self')
  createMine(@Body() dto: CreateFamilyDto, @CurrentUser() user: any) {
    return this.familiesService.createSelf(dto, user.sub)
  }

  /** 普通成员自助退出家庭组：创建者需先解散，不能直接退出 */
  @Post('mine/leave')
  @AuditLog('family', 'leave_self')
  leaveMine(@CurrentUser() user: any) {
    return this.familiesService.leaveSelf(user.sub)
  }

  @Get(':id')
  @Roles('ADMIN')
  findOne(@Param('id') id: string) {
    return this.familiesService.findOne(id)
  }

  @Get(':id/members')
  @Roles('ADMIN')
  listMembers(@Param('id') id: string) {
    return this.familiesService.listMembers(id)
  }

  @Post()
  @Roles('ADMIN')
  @AuditLog('family', 'create')
  create(@Body() dto: CreateFamilyDto, @CurrentUser() user: any) {
    return this.familiesService.create(dto, user.sub)
  }

  @Patch(':id')
  @Roles('ADMIN')
  @AuditLog('family', 'update')
  update(@Param('id') id: string, @Body() dto: UpdateFamilyDto) {
    return this.familiesService.update(id, dto)
  }

  @Post(':id/members')
  @Roles('ADMIN')
  @AuditLog('family', 'add_member')
  addMember(@Param('id') id: string, @Body() dto: AddMemberDto) {
    return this.familiesService.addMember(id, dto.userId)
  }

  @Delete(':id/members/:userId')
  @Roles('ADMIN')
  @AuditLog('family', 'remove_member')
  removeMember(@Param('id') id: string, @Param('userId') userId: string) {
    return this.familiesService.removeMember(id, userId)
  }

  @Delete(':id')
  @Roles('ADMIN')
  @AuditLog('family', 'delete')
  remove(@Param('id') id: string) {
    return this.familiesService.remove(id)
  }
}
