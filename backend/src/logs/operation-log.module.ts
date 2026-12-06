import { Module, NestModule, MiddlewareConsumer } from '@nestjs/common'
import { APP_INTERCEPTOR, APP_FILTER } from '@nestjs/core'
import { TypeOrmModule } from '@nestjs/typeorm'
import { OperationLog } from './operation-log.entity'
import { OperationLogService } from './operation-log.service'
import { LogsController } from './logs.controller'
import { OperationLogInterceptor } from '@common/interceptors/operation-log.interceptor'
import { AllExceptionsFilter } from '@common/filters/all-exceptions.filter'
import { TraceIdMiddleware } from '@common/middleware/trace-id.middleware'

@Module({
  imports: [TypeOrmModule.forFeature([OperationLog])],
  controllers: [LogsController],
  providers: [
    OperationLogService,
    OperationLogInterceptor,
    AllExceptionsFilter,
    // 全局拦截器：记录所有标注了 @AuditLog 的写操作
    { provide: APP_INTERCEPTOR, useExisting: OperationLogInterceptor },
    // 全局异常过滤器：统一状态码映射 + 补记被 guard 拒绝的写操作
    { provide: APP_FILTER, useExisting: AllExceptionsFilter },
  ],
  exports: [OperationLogService],
})
export class LogsModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(TraceIdMiddleware).forRoutes('*')
  }
}
