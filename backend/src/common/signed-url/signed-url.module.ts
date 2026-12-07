import { Module, Global } from '@nestjs/common'
import { SignedUrlService } from './signed-url.service'
import { SignedUrlController } from './signed-url.controller'

// @Global：StaticAuthGuard 与 main.ts 需直接注入
@Global()
@Module({
  providers: [SignedUrlService],
  controllers: [SignedUrlController],
  exports: [SignedUrlService],
})
export class SignedUrlModule {}
