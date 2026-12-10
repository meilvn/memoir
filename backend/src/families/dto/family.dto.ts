import { IsString, IsOptional, Length, IsUUID } from 'class-validator'

export class CreateFamilyDto {
  @IsString()
  @Length(1, 50)
  name: string

  /** 建组时可选指定创建者的用户 id，不传则用当前管理员 */
  @IsOptional()
  @IsUUID()
  ownerId?: string
}

export class UpdateFamilyDto {
  @IsOptional()
  @IsString()
  @Length(1, 50)
  name?: string
}

export class AddMemberDto {
  @IsUUID()
  userId: string
}

export class JoinFamilyDto {
  @IsString()
  @Length(4, 24)
  code: string
}
