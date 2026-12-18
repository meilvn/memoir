import { Type, Transform } from 'class-transformer'
import { IsOptional, IsInt, IsString, IsEnum, IsBoolean, IsUUID, MaxLength, Min, Max } from 'class-validator'

export class QueryMediaDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Type(() => Number)
  year?: number

  // 按相册筛选（相册详情页使用）
  @IsOptional()
  @IsUUID('all', { message: 'albumId 必须是合法的 UUID' })
  albumId?: string

  // 按出镜人物筛选（人物墙跳转画廊使用）
  @IsOptional()
  @IsUUID('all', { message: 'personId 必须是合法的 UUID' })
  personId?: string

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  @Type(() => Number)
  month?: number

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  @Type(() => Number)
  day?: number

  @IsOptional()
  @IsEnum(['PHOTO', 'VIDEO'])
  mediaType?: 'PHOTO' | 'VIDEO'

  // 只看收藏：传 true 时仅返回 is_favorite = 1 的媒体
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  favorite?: boolean

  // 关键词：匹配文件名、备注内容、备注标签、心情
  @IsOptional()
  @IsString()
  @MaxLength(100)
  keyword?: string

  @IsOptional()
  @IsString()
  tag?: string

  // ===== 本地 AI 打标维度（与人工 tag 分开）=====
  // AI 标签（数组元素精确匹配）
  @IsOptional()
  @IsString()
  aiTag?: string

  // 场景分类 / 情绪基调：标量列，等值匹配
  @IsOptional()
  @IsString()
  sceneCategory?: string

  @IsOptional()
  @IsString()
  emotionalTone?: string

  // 地点：模糊匹配 location.city / location.country
  @IsOptional()
  @IsString()
  @MaxLength(50)
  place?: string

  @IsOptional()
  @IsString()
  mood?: string

  @IsOptional()
  @IsInt()
  @Min(1)
  @Type(() => Number)
  page?: number

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(500)
  @Type(() => Number)
  limit?: number

  @IsOptional()
  @IsString()
  startDate?: string

  @IsOptional()
  @IsString()
  endDate?: string

  // 排序：newest 最新优先（默认）/ oldest 最早优先 / name 按文件名
  @IsOptional()
  @IsEnum(['newest', 'oldest', 'name'])
  sortBy?: 'newest' | 'oldest' | 'name'

  // keyset 游标分页：传入上一页返回的 nextCursor，忽略 page/skip
  @IsOptional()
  @IsString()
  @MaxLength(512)
  cursor?: string
}
