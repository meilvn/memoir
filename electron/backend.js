const { spawn } = require('child_process')
const { app } = require('electron')
const http = require('http')
const net = require('net')
const path = require('path')
const fs = require('fs')
const { randomBytes } = require('crypto')
const paths = require('./paths')

let child = null
let apiBase = ''
let logStream = null

const MAX_LOG_BYTES = 5 * 1024 * 1024 // 5 MB 自动轮转，防止日志无限膨胀

function openBackendLogStream(dir) {
  try {
    const logDir = path.join(dir, 'logs')
    fs.mkdirSync(logDir, { recursive: true })
    const logPath = path.join(logDir, 'backend.log')
    try {
      const st = fs.statSync(logPath)
      if (st.size > MAX_LOG_BYTES) {
        const prevPath = path.join(logDir, 'backend.prev.log')
        try { fs.unlinkSync(prevPath) } catch {}
        fs.renameSync(logPath, prevPath)
      }
    } catch {
      // 首次创建日志
    }
    const stream = fs.createWriteStream(logPath, { flags: 'a' })
    stream.write(`\n===== Backend start ${new Date().toISOString()} =====\n`)
    return stream
  } catch {
    return null
  }
}

function appendLog(level, text) {
  if (!logStream || !text) return
  try {
    const ts = new Date().toISOString()
    const lines = String(text).replace(/\r\n/g, '\n').split('\n')
    for (const line of lines) {
      if (line.trim()) logStream.write(`[${ts}] [${level}] ${line}\n`)
    }
  } catch {
    // 日志写入失败不影响主进程
  }
}

/** 前端请求后端时使用的真实地址（端口为启动时自动分配的空闲端口） */
function getApiBase() {
  return apiBase
}

/** 准备数据目录下的业务子目录 */
function ensureDataDirs(dir) {
  for (const sub of ['uploads', 'thumbnails', 'backups']) {
    fs.mkdirSync(path.join(dir, sub), { recursive: true })
  }
}

/**
 * 桌面端首次启动生成随机签名密钥并落盘，之后每次复用。
 * 生产环境缺 JWT_SECRET 后端会直接拒绝启动；持久化也保证重启软件不用重新登录。
 */
function ensureJwtSecret(dir) {
  const file = path.join(dir, 'jwt.secret')
  try {
    const existing = fs.readFileSync(file, 'utf8').trim()
    if (existing.length >= 32) return existing
  } catch {
    // 首次启动，下面生成
  }
  const secret = randomBytes(32).toString('hex')
  fs.writeFileSync(file, secret, { mode: 0o600 })
  return secret
}

/** 让系统分配一个空闲端口，避免与用户已有的 3000 端口冲突 */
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

/** 轮询后端端口，同时监听子进程提前退出或启动报错 */
function waitPort(port, proc, getStderr, timeoutMs = 90000) {
  return new Promise((resolve, reject) => {
    const start = Date.now()
    let settled = false
    let pollTimer = null

    const cleanup = () => {
      if (pollTimer) {
        clearTimeout(pollTimer)
        pollTimer = null
      }
      proc.removeListener('exit', onExit)
      proc.removeListener('error', onProcErr)
    }

    const fail = (err) => {
      if (settled) return
      settled = true
      cleanup()
      reject(err)
    }

    const onExit = (code) => {
      const detail = (getStderr?.() || '').trim()
      const tail = detail ? `：${detail.slice(-300)}` : ''
      fail(new Error(`后端进程提前退出（code=${code}）${tail}`))
    }

    const onProcErr = (err) => {
      fail(new Error(`无法拉起后端进程：${err?.message || err}`))
    }

    proc.once('exit', onExit)
    proc.once('error', onProcErr)

    const tick = () => {
      if (settled) return
      const req = http.get(`http://127.0.0.1:${port}/`, (res) => {
        res.destroy()
        if (!settled) {
          settled = true
          cleanup()
          resolve(true)
        }
      })
      req.on('error', () => {
        if (settled) return
        if (Date.now() - start > timeoutMs) {
          return fail(new Error(`后端在 ${Math.round(timeoutMs / 1000)} 秒内未就绪`))
        }
        pollTimer = setTimeout(tick, 300)
      })
    }
    tick()
  })
}

/**
 * 在本地拉起 NestJS 后端子进程。
 * ELECTRON_RUN_AS_NODE=1 让 Electron 这次以纯 Node 方式运行后端脚本，不再弹第二个窗口；
 * DATA_DIR 把所有上传/缩略图/备份/数据库统一指到 userData，避免打包后静态资源 404。
 */
async function startBackend(options = {}) {
  const dir = paths.dataDir()
  ensureDataDirs(dir)

  const port = await findFreePort()
  const secret = ensureJwtSecret(dir)
  const isProd = process.env.NODE_ENV === 'production' || app.isPackaged
  const env = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
    NODE_ENV: isProd ? 'production' : 'development',
    PORT: String(port),
    DATABASE_PATH: path.join(dir, 'family_memoir.db'),
    DATA_DIR: dir,
    JWT_SECRET: secret,
  }
  if (isProd) {
    env.DB_AUTO_MIGRATE = 'true'
  }
  if (options.corsOrigin) {
    env.CORS_ORIGIN = [process.env.CORS_ORIGIN, options.corsOrigin]
      .filter(Boolean)
      .join(',')
  }

  const entry = paths.backendEntry()
  child = spawn(process.execPath, [entry], {
    cwd: dir,
    env,
    stdio: 'pipe',
    windowsHide: true,
  })

  logStream = openBackendLogStream(dir)
  let recentStderr = ''
  child.stdout.on('data', (d) => {
    const text = d.toString()
    appendLog('INFO', text)
    console.log(`[backend] ${text.trim()}`)
  })
  child.stderr.on('data', (d) => {
    const msg = d.toString()
    recentStderr = (recentStderr + msg).slice(-1000)
    appendLog('ERROR', msg)
    console.error(`[backend] ${msg.trim()}`)
  })
  child.on('exit', (code) => {
    appendLog('INFO', `后端进程退出，code=${code}`)
    console.log(`[backend] 退出，code=${code}`)
  })

  try {
    await waitPort(port, child, () => recentStderr)
  } catch (err) {
    stopBackend()
    throw err
  }
  apiBase = `http://127.0.0.1:${port}`
  return child
}

/** 关闭后端子进程 */
function stopBackend() {
  if (child) {
    child.kill()
    child = null
  }
  if (logStream) {
    try { logStream.end() } catch {}
    logStream = null
  }
  apiBase = ''
}

module.exports = { startBackend, stopBackend, getApiBase }
