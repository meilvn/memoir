const { spawn } = require('child_process')
const { app } = require('electron')
const http = require('http')
const path = require('path')
const fs = require('fs')
const paths = require('./paths')

const PORT = Number(process.env.ELECTRON_BACKEND_PORT) || 3000
let child = null

/** 准备数据目录下的上传 / 缩略图子目录 */
function ensureDataDirs(dir) {
  for (const sub of ['uploads', 'thumbnails']) {
    fs.mkdirSync(path.join(dir, sub), { recursive: true })
  }
}

/** 轮询后端端口，就绪后 resolve */
function waitPort(port, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    const start = Date.now()
    const tick = () => {
      const req = http.get(`http://127.0.0.1:${port}/`, (res) => {
        res.destroy()
        resolve(true)
      })
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) {
          return reject(new Error(`后端在 ${timeoutMs}ms 内未就绪`))
        }
        setTimeout(tick, 300)
      })
    }
    tick()
  })
}

/**
 * 在本地拉起 NestJS 后端子进程。
 * 后端代码用 process.cwd() 解析 uploads/thumbnails，因此把 cwd 指到数据目录；
 * 数据库与上传目录通过环境变量 / 相对路径落在同一数据目录下。
 */
async function startBackend() {
  const dir = paths.dataDir()
  ensureDataDirs(dir)

  const entry = paths.backendEntry()
  const env = {
    ...process.env,
    // 开发态用 development 让 TypeORM 自动建表；打包后走 production（迁移管理表结构）
    NODE_ENV: process.env.NODE_ENV || (app.isPackaged ? 'production' : 'development'),
    PORT: String(PORT),
    DATABASE_PATH: path.join(dir, 'family_memoir.db'),
    UPLOAD_DIR: path.join(dir, 'uploads'),
  }

  child = spawn(process.execPath, [entry], {
    cwd: dir,
    env,
    stdio: 'pipe',
    windowsHide: true,
  })

  child.stdout.on('data', (d) => console.log(`[backend] ${d.toString().trim()}`))
  child.stderr.on('data', (d) => console.error(`[backend] ${d.toString().trim()}`))
  child.on('exit', (code) => console.log(`[backend] 退出，code=${code}`))

  await waitPort(PORT)
  return child
}

/** 关闭后端子进程 */
function stopBackend() {
  if (child) {
    child.kill()
    child = null
  }
}

module.exports = { startBackend, stopBackend, PORT }
