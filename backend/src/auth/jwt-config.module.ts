import { Module, Logger } from '@nestjs/common'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { JwtModule } from '@nestjs/jwt'

/**
 * JWT 配置。用 registerAsync + useFactory，确保在 ConfigModule 读完 .env 后再取密钥。
 * 生产环境缺少 JWT_SECRET 时直接拒绝启动，不回退默认值。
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
          if (isProd) throw new Error('缺少 JWT_SECRET 环境变量，生产环境不允许使用默认密钥启动')
          new Logger('JwtConfig').warn('未配置 JWT_SECRET，开发环境回退到内置默认密钥')
        }

        // ConfigService 只返回 string，这里收窄为 ms 库要求的字面量类型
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
