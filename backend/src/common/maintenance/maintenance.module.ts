import { Module } from '@nestjs/common'
import { OrphanCleanupService } from './orphan-cleanup.service'

@Module({
  providers: [OrphanCleanupService],
  exports: [OrphanCleanupService],
})
export class MaintenanceModule {}
