import { defineConfig } from 'vitest/config'
import { resolve } from 'path'

// 与 tsconfig.json 的 paths 对齐，供测试解析 @xxx 别名
export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
      '@media': resolve(__dirname, 'src/media'),
      '@albums': resolve(__dirname, 'src/albums'),
      '@families': resolve(__dirname, 'src/families'),
      '@notes': resolve(__dirname, 'src/notes'),
      '@users': resolve(__dirname, 'src/users'),
      '@auth': resolve(__dirname, 'src/auth'),
      '@logs': resolve(__dirname, 'src/logs'),
      '@common': resolve(__dirname, 'src/common'),
      '@admin': resolve(__dirname, 'src/admin'),
    },
  },
  test: {
    include: ['test/**/*.spec.ts'],
    environment: 'node',
  },
})
