import { Controller, Get, Query } from '@nestjs/common'
import { Roles } from '@common/decorators/roles.decorator'
import { OperationLogService } from './operation-log.service'
import { QueryOperationLogDto } from './dto/query-operation-log.dto'

@Controller('admin/logs')
@Roles('ADMIN')
export class LogsController {
  constructor(private operationLogService: OperationLogService) {}

  @Get()
  findAll(@Query() query: QueryOperationLogDto) {
    return this.operationLogService.findAll(query)
  }
}
