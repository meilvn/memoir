import { Module } from '@nestjs/common'
import { OrphanCleanupService } from './orphan-cleanup.service'
import { BackupHealthService } from './backup-health.service'
import { MigrationBootstrapService } from './migration-bootstrap.service'

@Module({
  providers: [OrphanCleanupService, BackupHealthService, MigrationBootstrapService],
  exports: [OrphanCleanupService, BackupHealthService],
})
export class MaintenanceModule {}
