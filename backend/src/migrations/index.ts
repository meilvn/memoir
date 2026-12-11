import { InitSchema1796543615053 } from './1796543615053-InitSchema'
import { AddMediaIndexes1796543700000 } from './1796543700000-AddMediaIndexes'
import { AddNoteUniqueIndex1796543800000 } from './1796543800000-AddNoteUniqueIndex'
import { AddFamilies1797000000000 } from './1797000000000-AddFamilies'
import { AddMediaVisibility1797100000000 } from './1797100000000-AddMediaVisibility'
import { AddMediaAiTags1797200000000 } from './1797200000000-AddMediaAiTags'
import { AddMediaThumbnails1797300000000 } from './1797300000000-AddMediaThumbnails'
import { AddAlbumMediaJoinTable1797400000000 } from './1797400000000-AddAlbumMediaJoinTable'
import { AddMediaTrashAndHash1797500000000 } from './1797500000000-AddMediaTrashAndHash'
import { AddInvitesAndComments1797600000000 } from './1797600000000-AddInvitesAndComments'
import { AddMilestonesAndFaces1797700000000 } from './1797700000000-AddMilestonesAndFaces'

/**
 * 全部幂等迁移集中导出，供 AppModule（运行时自检）与 data-source.ts（CLI）共用。
 * 用类引用而不是 `dist-db/src/migrations/*.js` 通配符匹配，
 * 这样打包前后只要编译产物在，就不会漏掉任何一份迁移。
 */
export const migrations = [
  InitSchema1796543615053,
  AddMediaIndexes1796543700000,
  AddNoteUniqueIndex1796543800000,
  AddFamilies1797000000000,
  AddMediaVisibility1797100000000,
  AddMediaAiTags1797200000000,
  AddMediaThumbnails1797300000000,
  AddAlbumMediaJoinTable1797400000000,
  AddMediaTrashAndHash1797500000000,
  AddInvitesAndComments1797600000000,
  AddMilestonesAndFaces1797700000000,
]

export const MIGRATION_COUNT = migrations.length
