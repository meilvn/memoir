// 临时诊断脚本：检查 admin 账号密码
const Database = require('better-sqlite3')
const bcrypt = require('bcrypt')

const db = new Database('./family_memoir.db', { readonly: true })
const u = db.prepare('SELECT id, username, email, role, password_hash FROM users WHERE username = ?').get('admin')
db.close()

if (!u) {
  console.log('admin 账号不存在')
  process.exit(0)
}

console.log('账号信息:', { id: u.id, username: u.username, email: u.email, role: u.role })
console.log('哈希:', u.password_hash)
console.log('')

const candidates = [
  'admin123', 'admin', '123456', 'admin@123', 'admin1234',
  'Admin123', 'Admin123!', 'password', '12345678', 'admin@2024',
  'admin2024', 'family123', 'test123',
]
let hit = null
for (const c of candidates) {
  const ok = bcrypt.compareSync(c, u.password_hash)
  if (ok) hit = c
  console.log(`${ok ? 'MATCH ' : '      '} ${c}`)
}
console.log('')
console.log(hit ? `✔ 实际密码是: ${hit}` : '✘ 常见候选都不匹配')
