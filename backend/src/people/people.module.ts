import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { Person } from './entities/person.entity'
import { MediaFace } from './entities/media-face.entity'
import { Media } from '@media/entities/media.entity'
import { PeopleService } from './people.service'
import { PeopleController } from './people.controller'

@Module({
  imports: [TypeOrmModule.forFeature([Person, MediaFace, Media])],
  controllers: [PeopleController],
  providers: [PeopleService],
  exports: [PeopleService],
})
export class PeopleModule {}
