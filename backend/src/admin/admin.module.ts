import { Module } from '@nestjs/common'
import { UsersModule } from '@users/users.module'
import { MaintenanceModule } from '@common/maintenance/maintenance.module'
import { AdminController } from './admin.controller'

@Module({
  imports: [UsersModule, MaintenanceModule],
  controllers: [AdminController],
})
export class AdminModule {}
