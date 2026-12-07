import { NestFactory } from '@nestjs/core'
import { ValidationPipe, Logger } from '@nestjs/common'
import { NestExpressApplication } from '@nestjs/platform-express'
import { ConfigService } from '@nestjs/config'
import { Request, Response, NextFunction } from 'express'
import { join } from 'path'
import { AppModule } from './app.module'
import { StaticAuthGuard } from '@common/guards/static-auth.guard'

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

  // 静态资源鉴权：express.static 默认直接吐磁盘文件、绕过 Nest 管道，
  // 因此必须在挂载静态目录之前插一层守卫，否则未登录用户只要猜到 URL 就能看全部家庭照片。
  // 注意：顺序不能反，express 按注册顺序匹配中间件。
  //
  // 鉴权方式已改为「短时效签名 URL」（见 SignedUrlService）：
  // 前端不再把 JWT 拼进图片地址，避免令牌经 URL 泄露到历史记录/Referer/反代日志。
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
        // 签名过期对 <img> 来说是"静默失败"（浏览器只显示破图），
        // 加上 no-store 避免中间层缓存住 401 响应。
        res.setHeader('Cache-Control', 'no-store')
        res.status(status).json({ statusCode: status, message: err?.message || '无权访问该资源' })
      })
  })

  // 路径基于项目根目录解析，避免受启动时 cwd 影响
  const rootDir = join(__dirname, '..')
  for (const dir of ['uploads', 'thumbnails']) {
    app.useStaticAssets(join(rootDir, dir), {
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
