const { app } = require('electron')
const path = require('path')

// 项目根目录：开发态 = 仓库根；打包后 = resources 目录
const root = app.isPackaged ? process.resourcesPath : path.join(__dirname, '..')

/** 后端编译产物入口（NestJS dist/main.js） */
function backendEntry() {
  return path.join(root, 'backend', 'dist', 'main.js')
}

/** 前端编译产物目录（Vite dist） */
function frontendDist() {
  return path.join(root, 'frontend', 'dist')
}

/**
 * 桌面端数据目录：
 * - 打包后走系统 userData（可写、按用户隔离）
 * - 开发态用仓库内 electron-data，避免污染后端开发库
 */
function dataDir() {
  return app.isPackaged ? app.getPath('userData') : path.join(root, 'electron-data')
}

module.exports = { root, backendEntry, frontendDist, dataDir }
