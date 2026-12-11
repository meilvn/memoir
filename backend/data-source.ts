import 'reflect-metadata'
import { config as loadEnv } from 'dotenv'
import { DataSource } from 'typeorm'
import { join } from 'path'
import { resolveDataDir } from './src/common/utils/data-dir'
import { User } from './src/users/entities/user.entity'
import { Media } from './src/media/entities/media.entity'
import { Note } from './src/notes/entities/note.entity'
import { MediaComment } from './src/notes/entities/media-comment.entity'
import { Album } from './src/albums/entities/album.entity'
import { AlbumMedia } from './src/albums/entities/album-media.entity'
import { Family } from './src/families/entities/family.entity'
import { FamilyMember } from './src/families/entities/family-member.entity'
import { OperationLog } from './src/logs/operation-log.entity'
import { FamilyMilestone } from './src/milestones/entities/family-milestone.entity'
import { Person } from './src/people/entities/person.entity'
import { MediaFace } from './src/people/entities/media-face.entity'
import { migrations } from './src/migrations'

// TypeORM CLI 专用数据源（migration:generate / migration:run / migration:revert）。
// 应用运行时走 AppModule 里的 TypeOrmModule.forRoot，两者共用同一份实体列表与 env。
//
// 说明：typeorm v1 的 CLI 以 ESM 方式直接加载数据源文件，无法加载 .ts，
// 因此脚本先用 tsconfig.datasource.json 编译到 dist-db/，再对编译产物执行 migration。
// 这里用相对路径导入，避免依赖 tsconfig 的 paths 别名。
loadEnv()

export default new DataSource({
  type: 'better-sqlite3',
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
  migrations,
  synchronize: false,
  logging: false,
  // 与运行时（AppModule）保持一致，避免 CLI 迁移时的锁行为与线上不同
  prepareDatabase: (db: any) => {
    db.pragma('journal_mode = WAL')
    db.pragma('busy_timeout = 5000')
    db.pragma('foreign_keys = ON')
  },
})
