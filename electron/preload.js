const { contextBridge, ipcRenderer } = require('electron')

// 安全模型：contextIsolation 开启、nodeIntegration 关闭。
// 只向页面暴露白名单方法，系统能力由主进程在 IPC 侧真正执行。
// get-info 用同步 IPC：前端 api 层在模块加载时就要拿到后端真实地址与数据目录。
const desktopInfo = ipcRenderer.sendSync('desktop:get-info') || {}

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  apiBase: desktopInfo.apiBase || '',
  dataDir: desktopInfo.dataDir || '',
  openDataFolder: () => ipcRenderer.invoke('desktop:open-data-folder'),
  minimize: () => ipcRenderer.send('window:minimize'),
  close: () => ipcRenderer.send('window:close'),
  getPrefs: () => ipcRenderer.invoke('desktop:get-prefs'),
  setPrefs: (partial) => ipcRenderer.invoke('desktop:set-prefs', partial),
  getLanInfo: () => ipcRenderer.invoke('desktop:get-lan-info'),
  openExternal: (url) => ipcRenderer.invoke('desktop:open-external', url),
  notifyOnThisDay: (payload) => ipcRenderer.invoke('desktop:notify-otd', payload),
  pickMediaFolder: () => ipcRenderer.invoke('desktop:pick-media-folder'),
  readPickedFile: (filePath) => ipcRenderer.invoke('desktop:read-media-file', filePath),
  onNavigate: (handler) => {
    if (typeof handler !== 'function') return () => {}
    const listener = (_event, targetPath) => handler(targetPath)
    ipcRenderer.on('desktop:navigate', listener)
    return () => ipcRenderer.removeListener('desktop:navigate', listener)
  },
})
