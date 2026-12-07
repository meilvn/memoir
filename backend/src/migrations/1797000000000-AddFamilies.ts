import { MigrationInterface, QueryRunner, Table, TableColumn, TableForeignKey, TableIndex } from 'typeorm'

/**
 * 引入家庭组：新建 families / family_members，给 users/media/albums 加 family_id。
 * 回填策略：把现有全部用户放入一个默认组，其照片与相册归入该组，行为保持不变。
 */
export class AddFamilies1797000000000 implements MigrationInterface {
  name = 'AddFamilies1797000000000'

  public async up(q: QueryRunner): Promise<void> {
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
    await q.createIndex('families', new TableIndex({ name: 'IDX_families_owner_id', columnNames: ['owner_id'] }))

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
    await q.createIndex('family_members', new TableIndex({ name: 'IDX_family_members_family_id', columnNames: ['family_id'] }))
    await q.createIndex('family_members', new TableIndex({ name: 'IDX_family_members_user_id', columnNames: ['user_id'] }))

    await q.addColumn('users', new TableColumn({ name: 'current_family_id', type: 'varchar', isNullable: true }))
    await q.addColumn('users', new TableColumn({ name: 'token_version', type: 'integer', default: 0 }))
    await q.addColumn('media', new TableColumn({ name: 'family_id', type: 'varchar', isNullable: true }))
    await q.addColumn('albums', new TableColumn({ name: 'family_id', type: 'varchar', isNullable: true }))
    await q.createIndex('media', new TableIndex({ name: 'IDX_media_family_id', columnNames: ['family_id'] }))
    await q.createIndex('users', new TableIndex({ name: 'IDX_users_current_family_id', columnNames: ['current_family_id'] }))

    // 回填：把现有用户打包成一个默认家庭，旧数据可见范围不变
    const users: Array<{ id: string; username: string }> = await q.query('SELECT id, username FROM users')
    if (users.length) {
      const ownerId = users[0].id
      const familyId = crypto.randomUUID()
      await q.query('INSERT INTO families (id, name, owner_id) VALUES (?, ?, ?)', [familyId, '默认家庭', ownerId])
      for (const u of users) {
        await q.query('INSERT INTO family_members (id, family_id, user_id, role) VALUES (?, ?, ?, ?)', [
          crypto.randomUUID(),
          familyId,
          u.id,
          u.id === ownerId ? 'OWNER' : 'MEMBER',
        ])
        await q.query('UPDATE users SET current_family_id = ? WHERE id = ?', [familyId, u.id])
      }
      // 只补空值，避免覆盖已归属其它家庭的记录
      await q.query('UPDATE media SET family_id = ? WHERE family_id IS NULL', [familyId])
      await q.query('UPDATE albums SET family_id = ? WHERE family_id IS NULL', [familyId])
    }
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.dropIndex('users', 'IDX_users_current_family_id')
    await q.dropIndex('media', 'IDX_media_family_id')
    await q.dropColumn('albums', 'family_id')
    await q.dropColumn('media', 'family_id')
    await q.dropColumn('users', 'token_version')
    await q.dropColumn('users', 'current_family_id')
    await q.dropTable('family_members')
    await q.dropTable('families')
  }
}
