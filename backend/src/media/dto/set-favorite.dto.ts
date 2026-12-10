import { IsBoolean } from 'class-validator'
import { Transform } from 'class-transformer'

// 显式设置收藏状态（幂等）：批量场景用，避免 toggle 重试导致状态反转
export class SetFavoriteDto {
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  isFavorite: boolean
}
