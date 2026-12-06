import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'
import { AuthModule } from '@auth/auth.module'
import { UsersModule } from '@users/users.module'
import { MediaModule } from '@media/media.module'
import { NotesModule } from '@notes/notes.module'
import { AdminModule } from '@admin/admin.module'
import { AlbumsModule } from '@albums/albums.module'
import { GuardsModule } from '@common/guards/guards.module'
import { LogsModule } from '@logs/operation-log.module'
import { User } from '@users/entities/user.entity'
import { Media } from '@media/entities/media.entity'
import { Note } from '@notes/entities/note.entity'
import { Album } from '@albums/entities/album.entity'
import { OperationLog } from '@logs/operation-log.entity'

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env'],
    }),
    TypeOrmModule.forRoot({
      type: 'better-sqlite3' as any,
      database: process.env.DATABASE_PATH || './family_memoir.db',
      entities: [User, Media, Note, Album, OperationLog],
      // synchronize 会在启动时按实体自动改表（甚至删列丢数据），生产环境必须关闭。
      // 默认仅在本地开发开启，且可用 DB_SYNC=false 强制关闭；生产请用 npm run migration:run 管理表结构。
      synchronize: process.env.NODE_ENV !== 'production' && process.env.DB_SYNC !== 'false',
      logging: false,
    }),
    AuthModule,
    UsersModule,
    MediaModule,
    NotesModule,
    AdminModule,
    AlbumsModule,
    GuardsModule,
    LogsModule,
  ],
  providers: [
  ],
})
export class AppModule {}
