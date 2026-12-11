import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'
import { join } from 'path'
import { resolveDataDir } from '@common/utils/data-dir'
import { AuthModule } from '@auth/auth.module'
import { UsersModule } from '@users/users.module'
import { MediaModule } from '@media/media.module'
import { NotesModule } from '@notes/notes.module'
import { AdminModule } from '@admin/admin.module'
import { AlbumsModule } from '@albums/albums.module'
import { FamiliesModule } from '@families/families.module'
import { GuardsModule } from '@common/guards/guards.module'
import { SignedUrlModule } from '@common/signed-url/signed-url.module'
import { LogsModule } from '@logs/operation-log.module'
import { MaintenanceModule } from '@common/maintenance/maintenance.module'
import { MilestonesModule } from './milestones/milestones.module'
import { PeopleModule } from './people/people.module'
import { User } from '@users/entities/user.entity'
import { Media } from '@media/entities/media.entity'
import { Note } from '@notes/entities/note.entity'
import { MediaComment } from '@notes/entities/media-comment.entity'
import { Album } from '@albums/entities/album.entity'
import { AlbumMedia } from '@albums/entities/album-media.entity'
import { Family } from '@families/entities/family.entity'
import { FamilyMember } from '@families/entities/family-member.entity'
import { OperationLog } from '@logs/operation-log.entity'
import { FamilyMilestone } from './milestones/entities/family-milestone.entity'
import { Person } from './people/entities/person.entity'
import { MediaFace } from './people/entities/media-face.entity'
import { migrations } from './migrations'

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env'],
    }),
    // 全局模块，需排在 GuardsModule 之前
    SignedUrlModule,
    TypeOrmModule.forRoot({
      type: 'better-sqlite3' as any,
      database: process.env.DATABASE_PATH || join(resolveDataDir(), 'family_memoir.db'),
      entities: [
        User,
        Media,
        Note,
        MediaComment,
        Album,
        AlbumMedia,
        Family,
        FamilyMember,
        OperationLog,
        FamilyMilestone,
        Person,
        MediaFace,
      ],
      // synchronize 会在启动时按实体自动改表（甚至删列丢数据），生产环境必须关闭。
      // 默认仅在本地开发开启，且可用 DB_SYNC=false 强制关闭；生产请用 npm run migration:run 管理表结构。
      synchronize: process.env.NODE_ENV !== 'production' && process.env.DB_SYNC !== 'false',
      // 迁移由 MigrationBootstrapService 统一调度：升级前可先拍保底快照，
      // 这里关闭 TypeORM 自带的启动时执行，避免快照还没拍就先改了表。
      migrations,
      migrationsRun: false,
      logging: false,
      // SQLite 并发相关设置：
      // - WAL：读不阻塞写、写不阻塞读（默认的 DELETE 日志模式下读写互斥，写请求会让读请求排队）
      // - busy_timeout：遇到写锁被占用时最多等待 5s 再报 SQLITE_BUSY，而不是立刻失败
      // - foreign_keys：显式开启外键约束（SQLite 默认关闭，实体上的 onDelete 级联不会生效）
      prepareDatabase: (db: any) => {
        db.pragma('journal_mode = WAL')
        db.pragma('busy_timeout = 5000')
        db.pragma('foreign_keys = ON')
      },
    }),
    AuthModule,
    UsersModule,
    MediaModule,
    NotesModule,
    AdminModule,
    AlbumsModule,
    FamiliesModule,
    GuardsModule,
    LogsModule,
    MaintenanceModule,
    MilestonesModule,
    PeopleModule,
  ],
  providers: [
  ],
})
export class AppModule {}
