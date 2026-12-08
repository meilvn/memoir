/* eslint-disable */
/**
 * 管理员账号种子脚本
 * ------------------------------------------------------------------
 * 幂等：已存在同名用户则直接跳过。
 * 若库中还没有家庭组，会一并创建「默认家庭」并把 admin 绑定进去，
 * 避免出现「有用户但没有组」的中间状态。
 *
 * 用法：
 *   npm run seed:admin
 *   ADMIN_PASSWORD=你的密码 npm run seed:admin    # 自定义初始密码
 */
const { join } = require('path')
const { randomUUID } = require('crypto')
const Database = require('better-sqlite3')
const bcrypt = require('bcrypt')

const ROOT = process.cwd()
// 允许 DATABASE_PATH 用相对或绝对路径，统一转成绝对路径
const DB_PATH = require('path').resolve(ROOT, process.env.DATABASE_PATH || './family_memoir.db')

const USERNAME = process.env.ADMIN_USERNAME || 'admin'
const PASSWORD = process.env.ADMIN_PASSWORD || 'admin123'
const EMAIL = process.env.ADMIN_EMAIL || 'admin@memoir.local'

if (PASSWORD === 'admin123') {
  console.log('提示：正在使用默认密码 admin123，部署到公网前请务必修改\n')
}

const db = new Database(DB_PATH)
db.pragma('foreign_keys = ON')

const now = new Date().toISOString()

const existing = db.prepare('SELECT id, role FROM users WHERE username = ?').get(USERNAME)
if (existing) {
  console.log(`用户 ${USERNAME} 已存在（id=${existing.id}，role=${existing.role}），跳过创建`)
  db.close()
  process.exit(0)
}

// 没有家庭组时先建一个，保证 admin 能立即看到/管理内容
let family = db.prepare('SELECT id, name FROM families ORDER BY created_at LIMIT 1').get()
let createdFamily = false
if (!family) {
  const familyId = randomUUID()
  db.prepare('INSERT INTO families (id, name, owner_id) VALUES (?, ?, ?)').run(
    familyId,
    '默认家庭',
    '', // owner 稍后回填为 admin 的 id
  )
  family = { id: familyId, name: '默认家庭' }
  createdFamily = true
}

const userId = randomUUID()
const hash = bcrypt.hashSync(PASSWORD, 10)

db.prepare(
  `INSERT INTO users (id, username, email, nickname, password_hash, role, current_family_id, token_version, created_at, updated_at)
   VALUES (?,?,?,?,?,?,?,?,?,?)`,
).run(userId, USERNAME, EMAIL, '管理员', hash, 'ADMIN', family.id, 0, now, now)

// 家庭组归属：新建的组由 admin 担任 OWNER；已有组则以 MEMBER 身份加入
const roleInFamily = createdFamily ? 'OWNER' : 'MEMBER'
db.prepare(
  'INSERT OR IGNORE INTO family_members (id, family_id, user_id, role, joined_at) VALUES (?,?,?,?,?)',
).run(randomUUID(), family.id, userId, roleInFamily, now)

if (createdFamily) {
  db.prepare('UPDATE families SET owner_id = ? WHERE id = ?').run(userId, family.id)
}

console.log('管理员账号已创建：')
console.log(`  用户名：${USERNAME}`)
console.log(`  密码：  ${PASSWORD}`)
console.log(`  邮箱：  ${EMAIL}`)
console.log(`  家庭组：${family.name}（${roleInFamily}）`)
console.log('\n请登录后立即修改密码。')

db.close()
