import { MigrationInterface, QueryRunner, Table, TableColumn, TableIndex } from 'typeorm'
import { randomUUID } from 'crypto'

/**
 * 引入家庭组：新建 families / family_members，给 users/media/albums 加 family_id。
 * 回填策略：把现有全部用户放入一个默认组，其照片与相册归入该组，行为保持不变。
 *
 * 全部操作幂等：老库可能已由 synchronize 建好这些表/字段。
 */
export class AddFamilies1797000000000 implements MigrationInterface {
  name = 'AddFamilies1797000000000'

  private async tableExists(q: QueryRunner, name: string): Promise<boolean> {
    const rows = await q.query(`SELECT name FROM sqlite_master WHERE type='table' AND name = ?`, [name])
    return rows.length > 0
  }

  private async columnExists(q: QueryRunner, table: string, column: string): Promise<boolean> {
    const rows: Array<{ name: string }> = await q.query(`PRAGMA table_info("${table}")`)
    return rows.some((r) => r.name === column)
  }

  public async up(q: QueryRunner): Promise<void> {
    if (!(await this.tableExists(q, 'families'))) {
      await q.createTable(
        new Table({
          name: 'families',
          columns: [
            { name: 'id', type: 'varchar', isPrimary: true, generationStrategy: 'uuid' },
            { name: 'name', type: 'varchar', length: '50' },
            { name: 'owner_id', type: 'varchar' },
            { name: 'created_at', type: 'datetime', default: `(datetime('now'))` },
            { name: 'updated_at', type: 'datetime', default: `(datetime('now'))` },
          ],
        }),
      )
    }
    await q.query(`CREATE INDEX IF NOT EXISTS "IDX_families_owner_id" ON "families" ("owner_id")`)

    if (!(await this.tableExists(q, 'family_members'))) {
      await q.createTable(
        new Table({
          name: 'family_members',
          columns: [
            { name: 'id', type: 'varchar', isPrimary: true, generationStrategy: 'uuid' },
            { name: 'family_id', type: 'varchar' },
            { name: 'user_id', type: 'varchar' },
            { name: 'role', type: 'varchar', length: '16', default: `'MEMBER'` },
            { name: 'joined_at', type: 'datetime', default: `(datetime('now'))` },
          ],
          uniques: [{ name: 'UQ_family_member', columnNames: ['family_id', 'user_id'] }],
        }),
      )
    }
    await q.query(`CREATE INDEX IF NOT EXISTS "IDX_family_members_family_id" ON "family_members" ("family_id")`)
    await q.query(`CREATE INDEX IF NOT EXISTS "IDX_family_members_user_id" ON "family_members" ("user_id")`)

    if (!(await this.columnExists(q, 'users', 'current_family_id'))) {
      await q.addColumn('users', new TableColumn({ name: 'current_family_id', type: 'varchar', isNullable: true }))
    }
    if (!(await this.columnExists(q, 'users', 'token_version'))) {
      await q.addColumn('users', new TableColumn({ name: 'token_version', type: 'integer', default: 0 }))
    }
    if (!(await this.columnExists(q, 'media', 'family_id'))) {
      await q.addColumn('media', new TableColumn({ name: 'family_id', type: 'varchar', isNullable: true }))
    }
    if (!(await this.columnExists(q, 'albums', 'family_id'))) {
      await q.addColumn('albums', new TableColumn({ name: 'family_id', type: 'varchar', isNullable: true }))
    }

    await q.query(`CREATE INDEX IF NOT EXISTS "IDX_media_family_id" ON "media" ("family_id")`)
    await q.query(`CREATE INDEX IF NOT EXISTS "IDX_users_current_family_id" ON "users" ("current_family_id")`)

    // 回填：把现有用户打包成一个默认家庭
    const existing = await q.query('SELECT id FROM families LIMIT 1')
    const users: Array<{ id: string }> = await q.query('SELECT id FROM users')
    if (existing.length === 0 && users.length) {
      const ownerId = users[0].id
      const familyId = randomUUID()
      await q.query('INSERT INTO families (id, name, owner_id) VALUES (?, ?, ?)', [familyId, '默认家庭', ownerId])
      for (const u of users) {
        await q.query('INSERT INTO family_members (id, family_id, user_id, role) VALUES (?, ?, ?, ?)', [
          randomUUID(),
          familyId,
          u.id,
          u.id === ownerId ? 'OWNER' : 'MEMBER',
        ])
        await q.query('UPDATE users SET current_family_id = ? WHERE id = ? AND current_family_id IS NULL', [
          familyId,
          u.id,
        ])
      }
      // 只补空值，避免覆盖已归属其它家庭的记录
      await q.query('UPDATE media SET family_id = ? WHERE family_id IS NULL', [familyId])
      await q.query('UPDATE albums SET family_id = ? WHERE family_id IS NULL', [familyId])
    }
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP INDEX IF EXISTS "IDX_users_current_family_id"`)
    await q.query(`DROP INDEX IF EXISTS "IDX_media_family_id"`)

    // SQLite 不支持 DROP COLUMN 前先删索引，逐列判断后重建表代价过高，
    // 这里仅回滚可安全删除的部分。
    for (const [table, column] of [
      ['albums', 'family_id'],
      ['media', 'family_id'],
      ['users', 'token_version'],
      ['users', 'current_family_id'],
    ] as Array<[string, string]>) {
      if (await this.columnExists(q, table, column)) {
        await q.query(`ALTER TABLE "${table}" DROP COLUMN "${column}"`)
      }
    }

    await q.query('DROP TABLE IF EXISTS "family_members"')
    await q.query('DROP TABLE IF EXISTS "families"')
  }
}
