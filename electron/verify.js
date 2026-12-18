/**
 * 桌面端发布自检：用真实 Electron（NODE 模式）拉起生产态 NestJS 后端，
 * 验证空库建表 + 老库升级 + 管理员健康检查 + 离线模型文件齐备。
 *
 * 用法：npm run verify:desktop
 */
const { spawn, execFileSync, execSync } = require('child_process')
const path = require('path')
const fs = require('fs')
const os = require('os')
const net = require('net')
const http = require('http')
const { once } = require('events')

const root = path.join(__dirname, '..')
const electronBin = require('electron')
const Database = require(path.join(root, 'backend', 'node_modules', 'better-sqlite3'))
const { DataSource } = require(path.join(root, 'backend', 'node_modules', 'typeorm'))

function ok(msg) {
  console.log(`  ✓ ${msg}`)
}

// Windows 上临时目录可能仍被短暂占用，带退避重试清理；失败仅告警，不影响自检结论。
async function safeRm(dir) {
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      fs.rmSync(dir, { recursive: true, force: true })
      return
    } catch (err) {
      const retryable = ['EBUSY', 'EPERM', 'EACCES', 'ENOTEMPTY'].includes(err?.code)
      if (!retryable || attempt === 5) {
        console.warn(`  ! 临时目录清理失败（已跳过）: ${dir} (${err?.code || err?.message || err})`)
        return
      }
      await new Promise((resolve) => setTimeout(resolve, attempt * 150))
    }
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg)
  ok(msg)
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.once('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port
      srv.close(() => resolve(port))
    })
  })
}

function waitPort(port, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const start = Date.now()
    const tick = () => {
      const req = http.get(`http://127.0.0.1:${port}/`, (res) => {
        res.destroy()
        resolve()
      })
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) return reject(new Error('后端启动超时'))
        setTimeout(tick, 300)
      })
    }
    tick()
  })
}

function request(port, method, urlPath, body, token) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : JSON.stringify(body)
    const headers = { 'Content-Type': 'application/json' }
    if (data) headers['Content-Length'] = Buffer.byteLength(data)
    if (token) headers.Authorization = `Bearer ${token}`
    const req = http.request({ hostname: '127.0.0.1', port, path: urlPath, method, headers }, (res) => {
      let raw = ''
      res.on('data', (d) => (raw += d))
      res.on('end', () => {
        let parsed = raw
        try {
          parsed = raw ? JSON.parse(raw) : null
        } catch {
          // 非 JSON 响应原样返回
        }
        resolve({ status: res.statusCode, body: parsed })
      })
    })
    req.on('error', reject)
    if (data) req.write(data)
    req.end()
  })
}

async function startBackend(dir, dbPath) {
  const port = await findFreePort()
  const env = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
    NODE_ENV: 'production',
    PORT: String(port),
    DATABASE_PATH: dbPath,
    DATA_DIR: dir,
    DB_AUTO_MIGRATE: 'true',
    JWT_SECRET: 'verify-only-secret-do-not-use-in-production-0123456789',
    CORS_ORIGIN: 'http://127.0.0.1:1',
  }
  fs.mkdirSync(path.join(dir, 'uploads'), { recursive: true })
  fs.mkdirSync(path.join(dir, 'thumbnails'), { recursive: true })
  const entry = path.join(root, 'backend', 'dist', 'main.js')
  const child = spawn(electronBin, [entry], {
    cwd: dir,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })
  let logs = ''
  child.stdout.on('data', (d) => (logs += d.toString()))
  child.stderr.on('data', (d) => (logs += d.toString()))
  await waitPort(port).catch((err) => {
    throw new Error(`${err.message}\n${logs}`)
  })
  return { child, port, getLogs: () => logs }
}

async function stopBackend(child) {
  if (!child || child.killed || child.exitCode !== null || child.signalCode !== null) return
  child.kill()
  await Promise.race([once(child, 'exit'), new Promise((r) => setTimeout(r, 3000))])
}

function openDb(file) {
  const db = new Database(file, { timeout: 10000 })
  db.pragma('busy_timeout = 10000')
  return db
}

function patchRole(file, username, role) {
  const db = openDb(file)
  try {
    db.prepare('UPDATE users SET role = ? WHERE username = ?').run(role, username)
  } finally {
    db.close()
  }
}

async function checkArtifacts() {
  console.log('\n[1/4] 检查打包产物与离线模型')
  const required = [
    'backend/dist/main.js',
    'backend/dist/migrations/index.js',
    'frontend/dist/index.html',
    'build/icon.ico',
    'electron/assets/icon.ico',
    'electron/main.js',
    'electron/backend.js',
    'electron/static-server.js',
    'electron/preload.js',
  ]
  for (const rel of required) {
    assert(fs.existsSync(path.join(root, rel)), `${rel} 存在`)
  }
  const modelDir = path.join(root, 'frontend', 'dist', 'models', 'face')
  const models = fs.existsSync(modelDir) ? fs.readdirSync(modelDir) : []
  for (const name of [
    'ssd_mobilenetv1_model-weights_manifest.json',
    'ssd_mobilenetv1_model.bin',
    'face_landmark_68_tiny_model-weights_manifest.json',
    'face_landmark_68_tiny_model.bin',
    'face_recognition_model-weights_manifest.json',
    'face_recognition_model.bin',
  ]) {
    assert(models.includes(name), `离线人脸模型 ${name} 已内置`)
  }
}

async function checkFreshStart() {
  console.log('\n[2/4] 空库：生产态启动自动建表 + 管理员健康检查')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'memoir-verify-fresh-'))
  const dbPath = path.join(dir, 'family_memoir.db')
  let child
  try {
    const started = await startBackend(dir, dbPath)
    child = started.child
    const { port } = started

    const registered = await request(port, 'POST', '/auth/register', {
      username: 'verifyadmin',
      email: 'verifyadmin@example.com',
      password: 'Verify1234',
    })
    assert(registered.status === 201 || registered.status === 200, '注册管理员账号成功')

    patchRole(dbPath, 'verifyadmin', 'ADMIN')
    const logged = await request(port, 'POST', '/auth/login', {
      identifier: 'verifyadmin',
      password: 'Verify1234',
    })
    assert(logged.status === 201 || logged.status === 200, '管理员登录成功')
    const token = logged.body?.access_token
    assert(Boolean(token), '登录返回 JWT')

    const health = await request(port, 'GET', '/admin/maintenance/health', undefined, token)
    assert(health.status === 200, 'GET /admin/maintenance/health 返回 200')
    assert(health.body?.database?.integrity === 'ok', '数据库完整性校验为 ok')
    assert(['healthy', 'warning', 'error'].includes(health.body?.status), '健康结论合法')

    const member = await request(port, 'POST', '/auth/register', {
      username: 'verifymember',
      email: 'verifymember@example.com',
      password: 'Verify1234',
    })
    assert(member.status === 201 || member.status === 200, '注册普通成员成功')
    const memberLogin = await request(port, 'POST', '/auth/login', {
      identifier: 'verifymember',
      password: 'Verify1234',
    })
    const denied = await request(
      port,
      'GET',
      '/admin/maintenance/health',
      undefined,
      memberLogin.body?.access_token,
    )
    assert(denied.status === 403, '普通成员访问维护接口被拒绝（403）')

    const backup = await request(port, 'POST', '/admin/maintenance/backup', {}, token)
    assert(backup.status === 201, 'POST /admin/maintenance/backup 生成快照')
    assert(/^memoir-\d{8}-\d{6}-manual\.db$/.test(backup.body?.filename || ''), '快照文件名格式正确')
    assert(
      fs.existsSync(path.join(dir, 'backups', backup.body.filename)),
      '快照文件真实落盘',
    )
    const list = await request(port, 'GET', '/admin/maintenance/backups', undefined, token)
    assert(
      (list.body || []).some((b) => b.filename === backup.body.filename),
      '快照列表包含新生成的备份',
    )

    await stopBackend(child)
    child = null

    const db = openDb(dbPath)
    try {
      const migrations = db.prepare('SELECT COUNT(*) AS c FROM migrations').get()
      assert(Number(migrations.c) === 11, '空库自动执行了全部 11 份幂等迁移')
      for (const table of ['users', 'media', 'notes', 'families', 'people', 'family_milestones']) {
        const row = db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get()
        ok(`${table} 表已建立（${row.c} 行）`)
      }
      const pre = fs
        .readdirSync(path.join(dir, 'backups'))
        .filter((f) => f.endsWith('-pre-migrate.db'))
      assert(pre.length === 0, '空库升级不产生多余的 pre-migrate 快照')
    } finally {
      db.close()
    }
  } finally {
    await stopBackend(child)
    await safeRm(dir)
  }
}

async function checkOldDbUpgrade() {
  console.log('\n[3/4] 老库：升级前 pre-migrate 保底快照 + 补齐迁移且不丢数据')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'memoir-verify-upgrade-'))
  const dbPath = path.join(dir, 'family_memoir.db')
  let child
  try {
    const migrationDir = path.join(root, 'backend', 'dist', 'migrations')
    const firstThree = [
      '1796543615053-InitSchema.js',
      '1796543700000-AddMediaIndexes.js',
      '1796543800000-AddNoteUniqueIndex.js',
    ].map((f) => {
      const mod = require(path.join(migrationDir, f))
      return Object.values(mod)[0]
    })
    const old = new DataSource({
      type: 'better-sqlite3',
      database: dbPath,
      entities: [],
      migrations: firstThree,
      synchronize: false,
    })
    await old.initialize()
    try {
      await old.runMigrations()
    } finally {
      await old.destroy()
    }
    const db = openDb(dbPath)
    try {
      db.prepare(
        'INSERT INTO users (id, username, email, password_hash, role) VALUES (?, ?, ?, ?, ?)',
      ).run('legacy-user', 'legacy', 'legacy@example.com', 'hash', 'ADMIN')
    } finally {
      db.close()
    }

    const started = await startBackend(dir, dbPath)
    child = started.child
    await stopBackend(child)
    child = null

    const backupDir = path.join(dir, 'backups')
    const snaps = fs.existsSync(backupDir) ? fs.readdirSync(backupDir) : []
    assert(snaps.some((f) => /^memoir-\d{8}-\d{6}-pre-migrate\.db$/.test(f)), '升级前生成了 pre-migrate 保底快照')

    const upgraded = openDb(dbPath)
    try {
      const migrations = upgraded.prepare('SELECT COUNT(*) AS c FROM migrations').get()
      assert(Number(migrations.c) === 11, '老库补齐到 11 份迁移')
      const rows = upgraded.prepare('SELECT id FROM users').all()
      assert(rows.some((r) => r.id === 'legacy-user'), '升级后老用户数据完整保留')
    } finally {
      upgraded.close()
    }
  } finally {
    await stopBackend(child)
    await safeRm(dir)
  }
}

async function checkNativeModules() {
  console.log('\n[4/4] Electron 环境下关键原生模块兼容性')
  const script = [
    'const m=["better-sqlite3","sharp","bcrypt"];',
    'for(const x of m){try{require(x);console.log(x+":OK")}catch(e){console.log(x+":FAIL "+e.message)}}',
  ].join('\n')
  const out = execFileSync(electronBin, ['-e', script], {
    cwd: path.join(root, 'backend'),
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    encoding: 'utf8',
    timeout: 30000,
  })
  for (const name of ['better-sqlite3', 'sharp', 'bcrypt']) {
    assert(out.includes(`${name}:OK`), `${name} 在 Electron 内可加载`)
  }
}

async function main() {
  console.log('家庭回忆录 · 桌面端发布自检')
  // 自检依赖最新编译产物，避免用陈旧 dist 得到假阳性
  execSync(`npm --prefix "${path.join(root, 'backend')}" run build`, {
    cwd: root,
    stdio: 'inherit',
    shell: true,
  })
  await checkArtifacts()
  await checkNativeModules()
  await checkFreshStart()
  await checkOldDbUpgrade()
  console.log('\n全部桌面端自检通过。')
}

main().catch((err) => {
  console.error('\n桌面端自检失败：', err?.stack || err)
  process.exit(1)
})
