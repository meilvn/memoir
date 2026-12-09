const { app, BrowserWindow, ipcMain, shell } = require('electron')
const path = require('path')
const paths = require('./paths')
const backend = require('./backend')

// 开发态（未打包）加载 Vite dev server（热更新）；打包后加载本地产物
const isDev = !app.isPackaged
let win = null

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

  if (isDev) {
    await win.loadURL('http://localhost:5173')
    win.webContents.openDevTools({ mode: 'detach' })
  } else {
    await win.loadFile(path.join(paths.frontendDist(), 'index.html'))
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

app.whenReady().then(async () => {
  if (process.platform === 'win32') {
    app.setAppUserModelId('com.memoir.desktop')
  }
  try {
    await backend.startBackend()
  } catch (err) {
    console.error('后端启动失败：', err)
  }
  await createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  backend.stopBackend()
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => backend.stopBackend())
