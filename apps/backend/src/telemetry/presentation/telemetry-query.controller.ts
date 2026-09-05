import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../auth/presentation/jwt-auth.guard';
import { OrgMembershipGuard } from '../../organizations/presentation/guards/org-membership.guard';
import { RolesGuard } from '../../organizations/presentation/guards/roles.guard';
import { ProjectScopeGuard } from '../../projects/presentation/guards/project-scope.guard';
import { QueryLogsDto } from './dto/query-logs.dto';
import { TelemetryQueryService } from '../application/telemetry-query.service';

@Controller('organizations/:orgId/projects/:projectId/logs')
@UseGuards(JwtAuthGuard, OrgMembershipGuard, ProjectScopeGuard)
export class TelemetryQueryController {
  constructor(private readonly queryService: TelemetryQueryService) {}

  @Get()
  @UseGuards(RolesGuard)
  @Roles('VIEWER')
  async query(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Query() query: QueryLogsDto,
  ) {
    // orgId/projectId are from verified guards, not from query
    // CurrentUser is not needed for repo (org/project isolation is enough), but we keep it for audit
    return this.queryService.query(orgId, projectId, {
      from: query.from,
      to: query.to,
      level: query.level,
      service: query.service,
      traceId: query.traceId,
      spanId: query.spanId,
      search: query.search,
      cursor: query.cursor,
      limit: query.limit,
    });
  }
}
