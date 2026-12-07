import { Module, Logger } from '@nestjs/common'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { JwtModule } from '@nestjs/jwt'

/**
 * JWT 配置。
 *
 * 原写法 `JwtModule.register({ secret: process.env.JWT_SECRET || '...' })` 有三个问题：
 *  1. register() 的配置对象在**模块加载时**立即求值，早于 ConfigModule.forRoot() 读取 .env，
 *     因此 process.env.JWT_SECRET 永远是 undefined，实际一直使用硬编码默认密钥；
 *     生产环境改 .env 里换密钥是无效的，等于密钥写死进了代码。
 *  2. 默认密钥是公开字符串，任何拿到仓库的人都能伪造任意用户的 token。
 *  3. 没有对生产环境做兜底检查，配错了也不会有任何提示。
 *
 * 改为 registerAsync + useFactory：等 ConfigModule 初始化完成后再读配置。
 */
@Module({
  imports: [
    ConfigModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const secret = config.get<string>('JWT_SECRET')
        const isProd = config.get<string>('NODE_ENV') === 'production'

        if (!secret) {
          if (isProd) {
            // 生产环境宁可不启动，也不能用可预测的默认密钥签发票据
            throw new Error('缺少 JWT_SECRET 环境变量，生产环境不允许使用默认密钥启动')
          }
          new Logger('JwtConfig').warn(
            '未配置 JWT_SECRET，开发环境回退到内置默认密钥（仅限本地调试）',
          )
        }

        // expiresIn 的类型是 ms 库的 StringValue 字面量联合，ConfigService 只能给出 string，
        // 这里做一次收窄：允许 '7d' / '12h' 这类写法
        const expiresIn = (config.get<string>('JWT_EXPIRES_IN') || '7d') as `${number}d` | `${number}h` | `${number}m` | `${number}s`

        return {
          secret: secret || 'family-memoir-jwt-secret-dev-2024',
          signOptions: { expiresIn },
        }
      },
    }),
  ],
  exports: [JwtModule],
})
export class JwtConfigModule {}
