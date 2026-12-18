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
    // 默认 5s 对 ffmpeg 抽帧/落盘类用例太紧：并行跑时 CPU 被抢就会假超时，
    // 这里放宽到 20s，避免打包脚本因为偶发超时中断
    testTimeout: 20000,
  },
})
