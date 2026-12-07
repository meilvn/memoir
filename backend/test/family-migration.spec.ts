import { describe, it, expect } from 'vitest'
import Database from 'better-sqlite3'
import { randomUUID } from 'crypto'

// 迁移 AddFamilies 的回填逻辑：把现有用户打包成默认家庭，旧数据可见范围不变
const BACKFILL_SQL = `
  CREATE TABLE IF NOT EXISTS families (
    id varchar PRIMARY KEY NOT NULL,
    name varchar(50) NOT NULL,
    owner_id varchar NOT NULL
  );
  CREATE TABLE IF NOT EXISTS family_members (
    id varchar PRIMARY KEY NOT NULL,
    family_id varchar NOT NULL,
    user_id varchar NOT NULL,
    role varchar(16) NOT NULL DEFAULT 'MEMBER',
    CONSTRAINT UQ_family_member UNIQUE (family_id, user_id)
  );
`

function setupDb(userCount: number) {
  const db = new Database(':memory:')
  db.exec(`
    CREATE TABLE users (id varchar PRIMARY KEY, username varchar, created_at datetime);
    CREATE TABLE media (id varchar PRIMARY KEY, uploaded_by varchar);
    CREATE TABLE albums (id varchar PRIMARY KEY, created_by varchar);
  `)
  db.exec(BACKFILL_SQL)

  const users = []
  for (let i = 0; i < userCount; i++) {
    const id = randomUUID()
    users.push(id)
    db.prepare('INSERT INTO users (id, username) VALUES (?, ?)').run(id, `u${i}`)
    db.prepare('INSERT INTO media (id, uploaded_by) VALUES (?, ?)').run(randomUUID(), id)
  }

  db.exec('ALTER TABLE users ADD COLUMN current_family_id varchar')
  db.exec('ALTER TABLE users ADD COLUMN token_version integer DEFAULT 0')
  db.exec('ALTER TABLE media ADD COLUMN family_id varchar')
  db.exec('ALTER TABLE albums ADD COLUMN family_id varchar')

  return { db, users }
}

function backfill(db: Database.Database, users: string[]) {
  if (!users.length) return null
  const ownerId = users[0]
  const familyId = randomUUID()
  db.prepare('INSERT INTO families (id, name, owner_id) VALUES (?, ?, ?)').run(familyId, '默认家庭', ownerId)
  for (const uid of users) {
    db.prepare('INSERT INTO family_members (id, family_id, user_id, role) VALUES (?, ?, ?, ?)').run(
      randomUUID(), familyId, uid, uid === ownerId ? 'OWNER' : 'MEMBER',
    )
    db.prepare('UPDATE users SET current_family_id = ? WHERE id = ?').run(familyId, uid)
  }
  // 只补空值，避免覆盖已经归属其它家庭的媒体
  db.prepare('UPDATE media SET family_id = ? WHERE family_id IS NULL').run(familyId)
  return familyId
}

describe('AddFamilies 迁移回填', () => {
  it('单用户：生成 1 个家庭，该用户为 OWNER，媒体全部归入', () => {
    const { db, users } = setupDb(1)
    const familyId = backfill(db, users)

    const families = db.prepare('SELECT * FROM families').all()
    expect(families).toHaveLength(1)
    expect(families[0].owner_id).toBe(users[0])

    const members = db.prepare('SELECT * FROM family_members').all() as any[]
    expect(members).toHaveLength(1)
    expect(members[0].role).toBe('OWNER')

    const media = db.prepare('SELECT family_id FROM media').all() as any[]
    expect(media.every((m) => m.family_id === familyId)).toBe(true)

    db.close()
  })

  it('多用户：全部进入同一家庭，仅首个为 OWNER', () => {
    const { db, users } = setupDb(3)
    backfill(db, users)

    const members = db.prepare('SELECT user_id, role FROM family_members').all() as any[]
    expect(members).toHaveLength(3)
    expect(members.filter((m) => m.role === 'OWNER')).toHaveLength(1)
    expect(members.find((m) => m.role === 'OWNER').user_id).toBe(users[0])

    const distinct = db.prepare('SELECT COUNT(DISTINCT family_id) n FROM family_members').get() as any
    expect(distinct.n).toBe(1)

    db.close()
  })

  it('无用户时不创建家庭', () => {
    const { db, users } = setupDb(0)
    const familyId = backfill(db, users)

    expect(familyId).toBeNull()
    expect(db.prepare('SELECT COUNT(*) n FROM families').get()).toEqual({ n: 0 })

    db.close()
  })

  it('非空 family_id 的媒体不被覆盖', () => {
    const { db, users } = setupDb(1)
    const otherFamily = randomUUID()
    db.prepare('INSERT INTO media (id, uploaded_by, family_id) VALUES (?, ?, ?)').run(
      randomUUID(), users[0], otherFamily,
    )

    backfill(db, users)

    const preserved = db.prepare('SELECT COUNT(*) n FROM media WHERE family_id = ?').get(otherFamily) as any
    expect(preserved.n).toBe(1)

    db.close()
  })

  it('唯一约束阻止重复加入同一家庭', () => {
    const { db, users } = setupDb(2)
    const familyId = backfill(db, users)

    expect(() =>
      db.prepare('INSERT INTO family_members (id, family_id, user_id, role) VALUES (?, ?, ?, ?)').run(
        randomUUID(), familyId!, users[0], 'MEMBER',
      ),
    ).toThrow(/UNIQUE/)

    db.close()
  })
})
