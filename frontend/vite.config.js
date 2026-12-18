import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = fileURLToPath(new URL('.', import.meta.url))

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// 只清理 dist/assets 下的旧哈希产物，保留 dist/models 等 public 复制内容。
function cleanAssetsPlugin() {
  return {
    name: 'clean-dist-assets',
    apply: 'build',
    async buildStart() {
      const assetsDir = path.resolve(__dirname, 'dist/assets')
      if (!fs.existsSync(assetsDir)) return
      for (const name of fs.readdirSync(assetsDir)) {
        const target = path.join(assetsDir, name)
        for (let attempt = 1; attempt <= 5; attempt++) {
          try {
            await fs.promises.rm(target, { recursive: true, force: true })
            break
          } catch (err) {
            const code = err?.code
            const retryable = code === 'EBUSY' || code === 'EPERM' || code === 'EACCES'
            if (!retryable || attempt === 5) {
              console.warn(`[clean-dist-assets] 跳过无法删除的旧产物 ${name}: ${code || err.message}`)
              break
            }
            await delay(attempt * 50)
          }
        }
      }
    },
  }
}

export default defineConfig({
  plugins: [vue(), cleanAssetsPlugin()],
  build: {
    // Windows 上偶发外部进程占用 dist 目录导致 rmdir 报 EBUSY；
    // 不强制清空旧产物（保留 public 模型），旧 assets 由 buildStart 钩子单独清理。
    emptyOutDir: false,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  css: {
    preprocessorOptions: {
      scss: {
        // 自动注入全局变量，各组件样式块无需手动 import
        additionalData: `@use "@/assets/styles/variables" as *;`,
      },
    },
  },
  server: {
    // host: true 让 Vite 监听 0.0.0.0，手机/平板才能通过局域网 IP 访问。
    // 否则默认只监听 localhost，同一 WiFi 下的移动设备连不上。
    host: true,
    port: 5173,
    // 局域网地址预先放行，避免 Vite 的 allowedHosts 校验拦截
    allowedHosts: true,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
})
