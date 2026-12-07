import { Controller, Post, Body, BadRequestException } from '@nestjs/common'
import { SignedUrlService } from './signed-url.service'
import { IsArray, IsString, ArrayMaxSize, IsOptional } from 'class-validator'

class SignPathsDto {
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  paths: string[]
}

class SignPathDto {
  @IsOptional()
  @IsString()
  path?: string
}

/**
 * 签名接口。必须登录才能调用（全局 AuthGuard 已覆盖，未标 @Public）。
 * 单次最多 200 条，避免被用来批量探测文件是否存在。
 */
@Controller('files')
export class SignedUrlController {
  constructor(private readonly signedUrl: SignedUrlService) {}

  @Post('sign')
  sign(@Body() dto: SignPathDto) {
    if (!dto?.path) throw new BadRequestException('缺少 path 参数')
    const signed = this.signedUrl.signPath(dto.path)
    if (!signed) throw new BadRequestException('路径不合法')
    return { url: `${signed.path}?${signed.query}` }
  }

  @Post('sign-batch')
  signBatch(@Body() dto: SignPathsDto) {
    if (!Array.isArray(dto?.paths)) throw new BadRequestException('paths 必须是数组')
    const urls = dto.paths.map((p) => {
      const signed = this.signedUrl.signPath(p)
      // 非法路径原样返回空串，前端自己降级为占位图，不因单条脏数据整体失败
      return signed ? `${signed.path}?${signed.query}` : ''
    })
    return { urls }
  }
}
