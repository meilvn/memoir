import { NestFactory } from '@nestjs/core'
import { ValidationPipe, Logger } from '@nestjs/common'
import { NestExpressApplication } from '@nestjs/platform-express'
import { ConfigService } from '@nestjs/config'
import { Request, Response, NextFunction } from 'express'
import { join } from 'path'
import { AppModule } from './app.module'
import { StaticAuthGuard } from '@common/guards/static-auth.guard'
import { resolveDataDir } from '@common/utils/data-dir'

const logger = new Logger('Bootstrap')

// 把 CORS_ORIGIN（逗号分隔）解析成白名单。
// 未配置时仅允许本地开发端口，绝不使用 origin: true（反射任意来源 + 允许凭据 = 任意站点可调用 API）。
function resolveCorsOrigins(raw?: string): string[] {
  const fallback = [
    'http://localhost:5173',
    'http://localhost:5174',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:5174',
  ]
  if (!raw) return fallback
  const list = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  return list.length ? list : fallback
}

// 开发环境下允许局域网访问（手机/平板用）。
// 局域网 IP 会随 DHCP 变化，写死白名单每次都要改 .env，
// 因此这里额外放行「私网地址 + 开发端口」的组合。
// 注意：仅在非生产环境生效，生产仍严格按 CORS_ORIGIN 白名单校验。
const DEV_PORTS = ['5173', '5174', '4173']
const PRIVATE_HOST_RE =
  /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d+)?$/

function isAllowedOrigin(origin: string, whitelist: string[], isProd: boolean): boolean {
  if (whitelist.includes(origin)) return true
  if (isProd) return false
  if (!PRIVATE_HOST_RE.test(origin)) return false
  try {
    const port = new URL(origin).port
    return DEV_PORTS.includes(port)
  } catch {
    return false
  }
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule)
  const config = app.get(ConfigService)
  const isProd = config.get('NODE_ENV') === 'production'

  // origin 用函数形式：显式白名单 + 开发期局域网放行
  const corsWhitelist = resolveCorsOrigins(config.get<string>('CORS_ORIGIN'))
  app.enableCors({
    origin: (origin, callback) => {
      // 无 Origin 的请求（同源导航、curl、移动端 WebView 预检）直接放行
      if (!origin) return callback(null, true)
      callback(null, isAllowedOrigin(origin, corsWhitelist, isProd))
    },
    credentials: true,
  })

  // 静态资源守卫：必须挂在 express.static 之前，否则未登录可直接读文件。
  // 鉴权走 SignedUrlService 的短时效签名。
  const staticAuth = app.get(StaticAuthGuard)
  const staticPrefixes = ['/uploads/', '/thumbnails/']

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!staticPrefixes.some((prefix) => req.path.startsWith(prefix))) return next()

    const ctx = {
      switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
    } as any
    Promise.resolve(staticAuth.canActivate(ctx))
      .then(() => next())
      .catch((err: any) => {
        const status = err?.getStatus?.() ?? 401
        // 避免中间层缓存 401，导致签名刷新后仍然拿不到图
        res.setHeader('Cache-Control', 'no-store')
        res.status(status).json({ statusCode: status, message: err?.message || '无权访问该资源' })
      })
  })

  // 静态目录与上传目录统一到 DATA_DIR：桌面端由 Electron 指向 userData，
  // Web 端沿用 process.cwd()，不再写死安装目录导致打包后图片全 404。
  const dataDir = resolveDataDir()
  for (const dir of ['uploads', 'thumbnails']) {
    app.useStaticAssets(join(dataDir, dir), {
      prefix: `/${dir}/`,
      index: false,
      fallthrough: false,
      setHeaders: (res) => res.setHeader('Cache-Control', 'private, max-age=86400'),
    })
  }

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: false,
    }),
  )

  app.enableShutdownHooks()

  const port = Number(config.get('PORT')) || 3000
  await app.listen(port)
  logger.log(`🚀 Server running on http://localhost:${port} (env=${isProd ? 'production' : 'development'})`)
}

bootstrap().catch((err) => {
  logger.error('应用启动失败', err instanceof Error ? err.stack : String(err))
  process.exit(1)
})
