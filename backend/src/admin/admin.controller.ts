import { Controller, Get, Post, Patch, Delete, Body, Param, Query, Res } from '@nestjs/common'
import { Response } from 'express'
import { UsersService } from '@users/users.service'
import { OrphanCleanupService } from '@common/maintenance/orphan-cleanup.service'
import { BackupHealthService } from '@common/maintenance/backup-health.service'
import { Roles } from '@common/decorators/roles.decorator'
import { AuditLog } from '@common/decorators/audit-log.decorator'
import { CreateUserDto, UpdateUserRoleDto } from '@users/dto/users.dto'

@Controller('admin')
@Roles('ADMIN')
export class AdminController {
  constructor(
    private usersService: UsersService,
    private orphanCleanupService: OrphanCleanupService,
    private backupHealthService: BackupHealthService,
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

  /** 一键健康巡检：DB 完整性、文件缺失、磁盘占用与快照时效 */
  @Get('maintenance/health')
  health() {
    return this.backupHealthService.checkHealth()
  }

  /** 手动立即生成一份在线热备快照 */
  @Post('maintenance/backup')
  @AuditLog('admin', 'backup_database')
  backup() {
    return this.backupHealthService.createBackup('manual')
  }

  /** 列出本地快照（健康报告里也带，单独提供便于刷新列表） */
  @Get('maintenance/backups')
  listBackups() {
    return this.backupHealthService.listBackups()
  }

  /** 下载指定快照：文件名白名单校验，杜绝路径穿越 */
  @Get('maintenance/backups/:filename')
  downloadBackup(@Param('filename') filename: string, @Res() res: Response) {
    const abs = this.backupHealthService.resolveBackupPath(filename)
    res.download(abs, filename)
  }

  /** 删除指定旧快照 */
  @Delete('maintenance/backups/:filename')
  @AuditLog('admin', 'delete_backup')
  deleteBackup(@Param('filename') filename: string) {
    return this.backupHealthService.deleteBackup(filename)
  }
}
