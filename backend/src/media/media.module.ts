import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { MulterModule } from '@nestjs/platform-express'
import { MediaService } from './media.service'
import { MediaController } from './media.controller'
import { TaggingService } from './tagging/tagging.service'
import { Media } from '@media/entities/media.entity'
import { diskStorage } from 'multer'
import { extname, join } from 'path'
import { mkdirSync } from 'fs'
import { randomUUID } from 'crypto'
import { resolveDataDir } from '@common/utils/data-dir'

@Module({
  imports: [
    TypeOrmModule.forFeature([Media]),
    MulterModule.register({
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          const dir = join(resolveDataDir(), 'uploads', 'temp')
          mkdirSync(dir, { recursive: true })
          cb(null, dir)
        },
        filename: (req, file, cb) => {
          const extName = extname(file.originalname)
          cb(null, `${Date.now()}_${randomUUID().slice(0, 8)}${extName}`)
        },
      }),
      // 视频不限制大小；图片的 500MB 上限由 MediaService 按类型校验
    }),
  ],
  providers: [MediaService, TaggingService],
  controllers: [MediaController],
  exports: [MediaService, TaggingService, TypeOrmModule],
})
export class MediaModule {}
