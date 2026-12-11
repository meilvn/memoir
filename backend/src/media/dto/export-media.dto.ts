import { IsOptional, IsUUID, IsArray } from 'class-validator'

export class ExportMediaDto {
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  mediaIds?: string[]

  @IsOptional()
  @IsUUID('4')
  albumId?: string

  @IsOptional()
  @IsUUID('all')
  personId?: string
}
