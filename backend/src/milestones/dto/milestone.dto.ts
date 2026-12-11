import { IsString, IsOptional, IsBoolean, IsEnum, Matches, MaxLength, IsNotEmpty } from 'class-validator'
import { MilestoneKind } from '../entities/family-milestone.entity'

export class CreateMilestoneDto {
  @IsString()
  @IsNotEmpty({ message: '纪念日标题不能为空' })
  @MaxLength(80)
  title: string

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '日期格式需为 YYYY-MM-DD' })
  milestoneDate: string

  @IsOptional()
  @IsEnum(['birthday', 'anniversary', 'custom'])
  kind?: MilestoneKind

  @IsOptional()
  @IsBoolean()
  repeatYearly?: boolean

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string

  @IsOptional()
  @IsString()
  coverMediaId?: string
}

export class UpdateMilestoneDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: '纪念日标题不能为空' })
  @MaxLength(80)
  title?: string

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '日期格式需为 YYYY-MM-DD' })
  milestoneDate?: string

  @IsOptional()
  @IsEnum(['birthday', 'anniversary', 'custom'])
  kind?: MilestoneKind

  @IsOptional()
  @IsBoolean()
  repeatYearly?: boolean

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null

  @IsOptional()
  @IsString()
  coverMediaId?: string | null
}
