import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { Family } from './entities/family.entity'
import { FamilyMember } from './entities/family-member.entity'
import { User } from '@users/entities/user.entity'
import { Media } from '@media/entities/media.entity'
import { Album } from '@albums/entities/album.entity'
import { FamilyBootstrapService } from './family-bootstrap.service'

@Module({
  imports: [TypeOrmModule.forFeature([Family, FamilyMember, User, Media, Album])],
  providers: [FamilyBootstrapService],
})
export class FamiliesModule {}
