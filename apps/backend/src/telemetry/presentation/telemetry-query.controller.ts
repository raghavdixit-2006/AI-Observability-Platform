import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../auth/presentation/jwt-auth.guard';
import { OrgMembershipGuard } from '../../organizations/presentation/guards/org-membership.guard';
import { RolesGuard } from '../../organizations/presentation/guards/roles.guard';
import { ProjectScopeGuard } from '../../projects/presentation/guards/project-scope.guard';
import { QueryLogsDto } from './dto/query-logs.dto';
import { PredictLogDto } from './dto/predict-log.dto';
import { TelemetryQueryService } from '../application/telemetry-query.service';
import { LogPredictionService } from '../application/log-prediction.service';

@Controller('organizations/:orgId/projects/:projectId/logs')
@UseGuards(JwtAuthGuard, OrgMembershipGuard, ProjectScopeGuard)
export class TelemetryQueryController {
  constructor(
    private readonly queryService: TelemetryQueryService,
    private readonly predictionService: LogPredictionService,
  ) {}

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

  @Post('predict')
  @UseGuards(RolesGuard)
  @Roles('VIEWER')
  async predict(
    @Param('orgId', ParseUUIDPipe) _orgId: string,
    @Param('projectId', ParseUUIDPipe) _projectId: string,
    @Body() dto: PredictLogDto,
  ) {
    return this.predictionService.predict(dto.message);
  }
}

