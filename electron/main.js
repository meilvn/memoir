const { app, BrowserWindow, ipcMain, shell, Tray, Menu, Notification, dialog, nativeImage } = require('electron')
const path = require('path')
const fs = require('fs')
const paths = require('./paths')
const backend = require('./backend')
const staticServer = require('./static-server')

// 开发态（未打包）加载 Vite dev server（热更新）；打包后加载本地产物
const isDev = !app.isPackaged
let win = null
let tray = null
let isQuitting = false
let lastPickedFolder = ''
let staticHandle = null

const MEDIA_EXT_MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.webm': 'video/webm',
  '.avi': 'video/x-msvideo',
  '.m4v': 'video/x-m4v',
}

const DEFAULT_PREFS = {
  minimizeToTray: true,
  onThisDayNotify: true,
  lastNotifiedDate: '',
}

function prefsFilePath() {
  return path.join(paths.dataDir(), 'desktop-prefs.json')
}

function loadPrefs() {
  try {
    const raw = fs.readFileSync(prefsFilePath(), 'utf8')
    const parsed = JSON.parse(raw)
    return { ...DEFAULT_PREFS, ...(parsed && typeof parsed === 'object' ? parsed : {}) }
  } catch {
    return { ...DEFAULT_PREFS }
  }
}

function savePrefs(partial) {
  const next = { ...loadPrefs(), ...(partial && typeof partial === 'object' ? partial : {}) }
  try {
    fs.mkdirSync(paths.dataDir(), { recursive: true })
    fs.writeFileSync(prefsFilePath(), JSON.stringify(next, null, 2), 'utf8')
  } catch (err) {
    console.warn('保存桌面端偏好失败：', err?.message)
  }
  return next
}

function showAndFocusWindow(targetPath) {
  if (!win || win.isDestroyed()) {
    createWindow().then(() => {
      if (targetPath && win && !win.isDestroyed()) {
        win.webContents.once('did-finish-load', () => {
          win.webContents.send('desktop:navigate', targetPath)
        })
      }
    })
    return
  }
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
  if (targetPath) {
    win.webContents.send('desktop:navigate', targetPath)
  }
}

function createTray() {
  if (tray) return
  const iconFile = process.platform === 'win32' ? 'icon.ico' : 'icon.png'
  const iconPath = path.join(__dirname, 'assets', iconFile)
  let trayIcon = nativeImage.createFromPath(iconPath)
  if (!trayIcon.isEmpty() && process.platform === 'darwin') {
    trayIcon = trayIcon.resize({ width: 18, height: 18 })
  }

  tray = new Tray(trayIcon)
  tray.setToolTip('家庭回忆录')
  const menu = Menu.buildFromTemplate([
    { label: '打开家庭回忆录', click: () => showAndFocusWindow() },
    { type: 'separator' },
    { label: '上传回忆', click: () => showAndFocusWindow('/upload') },
    { label: '年度回忆报告', click: () => showAndFocusWindow('/year-review') },
    { label: '家庭足迹', click: () => showAndFocusWindow('/places') },
    { label: '回忆画廊', click: () => showAndFocusWindow('/gallery') },
    { type: 'separator' },
    {
      label: '退出应用',
      click: () => {
        isQuitting = true
        app.quit()
      },
    },
  ])
  tray.setContextMenu(menu)
  tray.on('click', () => showAndFocusWindow())
  tray.on('double-click', () => showAndFocusWindow())
}

function scanMediaFolder(rootDir, maxFiles = 300, maxDepth = 4) {
  const results = []
  const queue = [{ dir: rootDir, depth: 0 }]

  while (queue.length && results.length < maxFiles) {
    const { dir, depth } = queue.shift()
    let entries = []
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const ent of entries) {
      if (results.length >= maxFiles) break
      const full = path.join(dir, ent.name)
      if (ent.isDirectory()) {
        if (depth < maxDepth && !ent.name.startsWith('.')) {
          queue.push({ dir: full, depth: depth + 1 })
        }
      } else if (ent.isFile()) {
        const ext = path.extname(ent.name).toLowerCase()
        const mimeType = MEDIA_EXT_MIME[ext]
        if (!mimeType) continue
        try {
          const st = fs.statSync(full)
          if (st.size > 0 && st.size <= 50 * 1024 * 1024) {
            results.push({ path: full, name: ent.name, size: st.size, mimeType })
          }
        } catch {
          // ignore unreadable file
        }
      }
    }
  }
  return results
}

async function createWindow() {
  const iconFile = process.platform === 'win32' ? 'icon.ico' : 'icon.png'
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#F8F5F0',
    icon: path.join(__dirname, 'assets', iconFile),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })

  // 关闭窗口时若启用最小化到托盘，则隐藏窗口保持后台常驻
  win.on('close', (e) => {
    const prefs = loadPrefs()
    if (!isQuitting && prefs.minimizeToTray && tray) {
      e.preventDefault()
      win.hide()
    }
  })

  if (isDev) {
    await win.loadURL('http://localhost:5173')
    win.webContents.openDevTools({ mode: 'detach' })
  } else {
    // 走本机静态服务而不是 file://：保证资源路径、SPA 路由刷新和离线人脸模型都能加载
    if (!staticHandle) {
      staticHandle = await staticServer.startStaticServer(paths.frontendDist())
    }
    await win.loadURL(staticHandle.origin)
  }

  // 外部链接交给系统浏览器，不在应用内打开
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })
}

// 窗口控制 IPC（页面通过 window.electronAPI 调用）
ipcMain.on('window:minimize', () => win && win.minimize())
ipcMain.on('window:close', () => win && win.close())

// 桌面端偏好读取与保存
ipcMain.handle('desktop:get-prefs', () => {
  const { minimizeToTray, onThisDayNotify } = loadPrefs()
  return { minimizeToTray, onThisDayNotify }
})

ipcMain.handle('desktop:set-prefs', (_event, partial) => {
  const allowed = {}
  if (typeof partial?.minimizeToTray === 'boolean') allowed.minimizeToTray = partial.minimizeToTray
  if (typeof partial?.onThisDayNotify === 'boolean') allowed.onThisDayNotify = partial.onThisDayNotify
  const saved = savePrefs(allowed)
  return { minimizeToTray: saved.minimizeToTray, onThisDayNotify: saved.onThisDayNotify }
})

// 每日「历史上的今天」系统通知（每天最多提醒一次）
// preload 同步读取：前端 api 层在模块初始化时就要拿到真实后端地址
ipcMain.on('desktop:get-info', (event) => {
  event.returnValue = {
    apiBase: backend.getApiBase(),
    dataDir: paths.dataDir(),
  }
})

// 设置页「打开数据文件夹」：便于插 U 盘做异地冷备
ipcMain.handle('desktop:open-data-folder', async () => {
  const err = await shell.openPath(paths.dataDir())
  return { opened: !err, error: err || '' }
})

ipcMain.handle('desktop:notify-otd', (_event, payload) => {
  const count = Number(payload?.count || 0)
  if (!count || !Notification.isSupported()) return { shown: false }
  const prefs = loadPrefs()
  if (!prefs.onThisDayNotify) return { shown: false }

  const today = new Date().toISOString().slice(0, 10)
  if (prefs.lastNotifiedDate === today) return { shown: false }

  const yearHint = payload?.year ? `（最早拍摄于 ${payload.year} 年）` : ''
  const notice = new Notification({
    title: '历史上的今天 · 家庭回忆录',
    body: `今天有 ${count} 张往年回忆${yearHint}，点击翻阅重温`,
    silent: false,
  })
  notice.on('click', () => showAndFocusWindow('/'))
  notice.show()
  savePrefs({ lastNotifiedDate: today })
  return { shown: true }
})

// 原生文件夹批量选择（配合 read-media-file 逐个安全读取，不占爆内存）
ipcMain.handle('desktop:pick-media-folder', async () => {
  if (!win || win.isDestroyed()) return { canceled: true, folderPath: '', files: [] }
  const res = await dialog.showOpenDialog(win, {
    title: '选择要导入的家庭照片文件夹',
    properties: ['openDirectory'],
  })
  if (res.canceled || !res.filePaths?.length) {
    return { canceled: true, folderPath: '', files: [] }
  }
  const folderPath = path.resolve(res.filePaths[0])
  lastPickedFolder = folderPath
  const files = scanMediaFolder(folderPath, 300, 4)
  return { canceled: false, folderPath, files }
})

ipcMain.handle('desktop:read-media-file', (_event, targetPath) => {
  if (!lastPickedFolder || typeof targetPath !== 'string') {
    throw new Error('请先选择要导入的文件夹')
  }
  const resolved = path.resolve(targetPath)
  const rel = path.relative(lastPickedFolder, resolved)
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error('禁止访问选定目录之外的文件')
  }
  const ext = path.extname(resolved).toLowerCase()
  if (!MEDIA_EXT_MIME[ext]) {
    throw new Error('不支持的文件类型')
  }
  const buf = fs.readFileSync(resolved)
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
})

app.whenReady().then(async () => {
  if (process.platform === 'win32') {
    app.setAppUserModelId('com.memoir.desktop')
  }

  if (!isDev) {
    try {
      staticHandle = await staticServer.startStaticServer(paths.frontendDist())
    } catch (err) {
      console.error('前端静态服务启动失败：', err)
      dialog.showErrorBox('启动失败', `无法加载应用界面：${err?.message || err}`)
      app.quit()
      return
    }
  }

  try {
    await backend.startBackend({ corsOrigin: staticHandle?.origin })
  } catch (err) {
    console.error('后端启动失败：', err)
    dialog.showErrorBox(
      '启动失败',
      `本地服务未能启动：${err?.message || err}\n\n请检查数据目录权限或稍后重试。`,
    )
    backend.stopBackend()
    if (staticHandle) {
      await staticHandle.close().catch(() => {})
      staticHandle = null
    }
    isQuitting = true
    app.quit()
    return
  }
  createTray()
  await createWindow()

  app.on('activate', () => {
    showAndFocusWindow()
  })
})

app.on('window-all-closed', () => {
  const prefs = loadPrefs()
  if (prefs.minimizeToTray && tray && !isQuitting) return
  backend.stopBackend()
  if (staticHandle) {
    void staticHandle.close()
    staticHandle = null
  }
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  isQuitting = true
  if (tray) {
    tray.destroy()
    tray = null
  }
  backend.stopBackend()
  if (staticHandle) {
    void staticHandle.close()
    staticHandle = null
  }
})
