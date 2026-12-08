import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthGuard } from './auth.guard';
import { RolesGuard } from './roles.guard';
import { StaticAuthGuard } from './static-auth.guard';
import { APP_GUARD } from '@nestjs/core';
import { JwtConfigModule } from '@auth/jwt-config.module';
import { User } from '@users/entities/user.entity';

@Module({
  // AuthGuard 需查库补全 role / familyId，故引入 User 仓库
  imports: [PassportModule, JwtConfigModule, TypeOrmModule.forFeature([User])],
  providers: [
    {
      provide: APP_GUARD,
      useClass: AuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    // 供 main.ts 通过 app.get() 取出，挂到 express.static 上
    StaticAuthGuard,
  ],
  exports: [StaticAuthGuard],
})
export class GuardsModule {}
