import { Controller, Get, Post, Patch, Delete, Body, Param, Query } from '@nestjs/common'
import { UsersService } from '@users/users.service'
import { OrphanCleanupService } from '@common/maintenance/orphan-cleanup.service'
import { Roles } from '@common/decorators/roles.decorator'
import { AuditLog } from '@common/decorators/audit-log.decorator'
import { CreateUserDto, UpdateUserRoleDto } from '@users/dto/users.dto'

@Controller('admin')
@Roles('ADMIN')
export class AdminController {
  constructor(
    private usersService: UsersService,
    private orphanCleanupService: OrphanCleanupService,
  ) {}

  @Get('users')
  getUsers() {
    return this.usersService.findAll()
  }

  @Post('users')
  @AuditLog('admin', 'create_user')
  createUser(@Body() dto: CreateUserDto) {
    return this.usersService.create(dto, 'admin')
  }

  @Patch('users/:id/role')
  @AuditLog('admin', 'update_role')
  updateUserRole(@Param('id') id: string, @Body() dto: UpdateUserRoleDto) {
    return this.usersService.updateRole(id, dto)
  }

  @Delete('users/:id')
  @AuditLog('admin', 'delete_user')
  deleteUser(@Param('id') id: string) {
    return this.usersService.remove(id)
  }

  /** 手动触发孤儿文件清扫（支持 ?dryRun=true 预检） */
  @Post('maintenance/cleanup-orphans')
  @AuditLog('admin', 'cleanup_orphans')
  cleanupOrphans(@Query('dryRun') dryRun?: string) {
    return this.orphanCleanupService.sweep({
      dryRun: dryRun === 'true' || dryRun === '1',
    })
  }
}
