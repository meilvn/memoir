import { Module, Global } from '@nestjs/common'
import { SignedUrlService } from './signed-url.service'
import { SignedUrlController } from './signed-url.controller'

// 标记为 @Global：StaticAuthGuard（在 GuardsModule 中）与 main.ts 都要用它
@Global()
@Module({
  providers: [SignedUrlService],
  controllers: [SignedUrlController],
  exports: [SignedUrlService],
})
export class SignedUrlModule {}
