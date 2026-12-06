import { IsOptional, IsString, IsInt, IsBooleanString, Min, Max } from 'class-validator'
import { Type } from 'class-transformer'

export class QueryOperationLogDto {
  @IsOptional()
  @IsString()
  module?: string

  @IsOptional()
  @IsString()
  action?: string

  @IsOptional()
  @IsString()
  userId?: string

  @IsOptional()
  @IsString()
  username?: string

  @IsOptional()
  @IsBooleanString()
  success?: string

  // ISO 字符串，如 2026-12-01T00:00:00.000Z
  @IsOptional()
  @IsString()
  startDate?: string

  @IsOptional()
  @IsString()
  endDate?: string

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number = 20
}
