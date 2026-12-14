import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  plugins: [vue()],
  build: {
    // Windows 上偶发外部进程占用 dist 目录导致 rmdir 报 EBUSY；
    // 不强制清空旧产物，新构建按文件名哈希覆盖写入，避免打包被目录锁卡死。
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
