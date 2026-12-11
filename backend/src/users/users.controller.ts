import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  UploadedFile,
  UseInterceptors,
  BadRequestException,
} from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import { diskStorage } from 'multer'
import { extname, join } from 'path'
import { mkdirSync } from 'fs'
import { randomUUID } from 'crypto'
import { UsersService } from '@users/users.service'
import { CurrentUser } from '@common/decorators/current-user.decorator'
import { Roles } from '@common/decorators/roles.decorator'
import { AuditLog } from '@common/decorators/audit-log.decorator'
import { resolveDataDir } from '@common/utils/data-dir'
import { CreateUserDto, UpdateUserRoleDto, UpdateProfileDto, ChangePasswordDto } from '@users/dto/users.dto'

const avatarDir = () => join(resolveDataDir(), 'uploads', 'avatars')
const AVATAR_MIME = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const AVATAR_MAX_SIZE = 5 * 1024 * 1024

@Controller('users')
export class UsersController {
  constructor(private usersService: UsersService) {}

  @Get('me')
  getMe(@CurrentUser() user: any) {
    return this.usersService.findOne(user.sub)
  }

  @Post('me/avatar')
  @AuditLog('avatar', 'upload')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (req, file, cb) => {
          const dir = avatarDir()
          mkdirSync(dir, { recursive: true })
          cb(null, dir)
        },
        filename: (req, file, cb) => {
          cb(null, `${Date.now()}_${randomUUID().slice(0, 8)}${extname(file.originalname).toLowerCase()}`)
        },
      }),
      limits: { fileSize: AVATAR_MAX_SIZE },
      fileFilter: (req, file, cb) => {
        if (!AVATAR_MIME.includes(file.mimetype)) {
          return cb(new BadRequestException('仅支持 JPG / PNG / WebP / GIF 图片'), false)
        }
        cb(null, true)
      },
    }),
  )
  uploadAvatar(@UploadedFile() file: Express.Multer.File, @CurrentUser() user: any) {
    return this.usersService.updateAvatar(user.sub, file)
  }

  @Patch('me')
  @AuditLog('profile', 'update')
  updateProfile(@CurrentUser() user: any, @Body() dto: UpdateProfileDto) {
    return this.usersService.updateProfile(user.sub, dto)
  }

  @Post('me/change-password')
  @AuditLog('profile', 'change_password')
  changePassword(@CurrentUser() user: any, @Body() dto: ChangePasswordDto) {
    return this.usersService.changePassword(user.sub, dto)
  }

  @Get()
  @Roles('ADMIN')
  findAll() {
    return this.usersService.findAll()
  }

  @Post()
  @Roles('ADMIN')
  @AuditLog('user', 'create')
  create(@Body() dto: CreateUserDto, @CurrentUser() user: any) {
    return this.usersService.create(dto, user.sub)
  }

  @Patch(':id/role')
  @Roles('ADMIN')
  @AuditLog('user', 'update_role')
  updateRole(@Param('id') id: string, @Body() dto: UpdateUserRoleDto) {
    return this.usersService.updateRole(id, dto)
  }

  @Delete(':id')
  @Roles('ADMIN')
  @AuditLog('user', 'delete')
  remove(@Param('id') id: string) {
    return this.usersService.remove(id)
  }
}
