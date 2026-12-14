import {
  IsOptional,
  IsString,
  IsNumber,
  IsBoolean,
  IsArray,
  ArrayMinSize,
  ArrayMaxSize,
  IsUUID,
  MaxLength,
  Min,
  Max,
  IsDateString,
} from 'class-validator'
import { Type } from 'class-transformer'

export class UpdateMediaMetadataDto {
  @IsOptional()
  @IsDateString({}, { message: 'takenAt 必须是合法的日期格式' })
  takenAt?: string

  @IsOptional()
  @IsString()
  @MaxLength(60)
  city?: string

  @IsOptional()
  @IsString()
  @MaxLength(60)
  district?: string

  @IsOptional()
  @IsString()
  @MaxLength(60)
  country?: string

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat?: number

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  lon?: number

  @IsOptional()
  @IsBoolean()
  clearLocation?: boolean
}

export class BatchUpdateMediaMetadataDto extends UpdateMediaMetadataDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsUUID('all', { each: true })
  mediaIds: string[]
}
