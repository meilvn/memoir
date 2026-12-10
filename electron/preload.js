const { contextBridge, ipcRenderer } = require('electron')

// 安全模型：contextIsolation 开启、nodeIntegration 关闭。
// 只向页面暴露白名单方法，系统能力由主进程在 IPC 侧真正执行。
contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  minimize: () => ipcRenderer.send('window:minimize'),
  close: () => ipcRenderer.send('window:close'),
  getPrefs: () => ipcRenderer.invoke('desktop:get-prefs'),
  setPrefs: (partial) => ipcRenderer.invoke('desktop:set-prefs', partial),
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
