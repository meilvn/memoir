import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { FamilyMilestone } from './entities/family-milestone.entity'
import { Media } from '@media/entities/media.entity'
import { MilestonesService } from './milestones.service'
import { MilestonesController } from './milestones.controller'

@Module({
  imports: [TypeOrmModule.forFeature([FamilyMilestone, Media])],
  controllers: [MilestonesController],
  providers: [MilestonesService],
  exports: [MilestonesService],
})
export class MilestonesModule {}
