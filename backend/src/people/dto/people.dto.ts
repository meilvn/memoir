import {
  IsArray,
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
  ArrayMinSize,
  ArrayMaxSize,
  Min,
  Max,
} from 'class-validator'
import { Type } from 'class-transformer'

export class FaceBoxDto {
  @IsNumber()
  @Min(0)
  @Max(1)
  x: number

  @IsNumber()
  @Min(0)
  @Max(1)
  y: number

  @IsNumber()
  @Min(0)
  @Max(1)
  width: number

  @IsNumber()
  @Min(0)
  @Max(1)
  height: number
}

export class DetectedFaceDto {
  @ValidateNested()
  @Type(() => FaceBoxDto)
  box: FaceBoxDto

  @IsArray()
  @ArrayMinSize(64)
  @ArrayMaxSize(512)
  @IsNumber({}, { each: true })
  descriptor: number[]

  @IsOptional()
  @IsNumber()
  confidence?: number
}

export class ScanMediaFacesDto {
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => DetectedFaceDto)
  faces: DetectedFaceDto[]
}

export class UpdatePersonDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  name?: string

  @IsOptional()
  @IsBoolean()
  isHidden?: boolean
}

export class MergePeopleDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('all', { each: true })
  sourceIds: string[]

  @IsUUID('all')
  targetId: string
}

export class AssignPersonToMediaDto {
  @IsOptional()
  @IsUUID('all')
  personId?: string

  @IsOptional()
  @IsString()
  @MaxLength(64)
  name?: string
}
