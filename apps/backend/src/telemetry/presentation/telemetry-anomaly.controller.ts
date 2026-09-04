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
import { QueryAnomaliesDto } from './dto/query-anomalies.dto';
import { AnomalyQueryService } from '../application/anomaly-query.service';
import { AnomalyDto } from './dto/anomaly.dto';

@Controller('organizations/:orgId/projects/:projectId/anomalies')
@UseGuards(JwtAuthGuard, OrgMembershipGuard, ProjectScopeGuard)
export class TelemetryAnomalyController {
  constructor(private readonly anomalyQueryService: AnomalyQueryService) {}

  @Get()
  @UseGuards(RolesGuard)
  @Roles('VIEWER')
  async anomalies(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Query() query: QueryAnomaliesDto,
  ) {
    const result = await this.anomalyQueryService.list(orgId, projectId, {
      from: query.from,
      to: query.to,
      metric: query.metric,
      severity: query.severity,
      direction: query.direction,
      cursor: query.cursor,
      limit: query.limit,
    });
    const dtos = result.items.map((a) => {
      const dto = new AnomalyDto();
      dto.anomalyId = a.anomalyId;
      dto.timestamp = a.timestamp.toISOString();
      dto.metric = a.metric;
      dto.value = a.value;
      dto.baselineMean = a.baselineMean;
      dto.baselineStdDev = a.baselineStdDev;
      dto.zScore = a.zScore;
      dto.direction = a.direction;
      dto.severity = a.severity;
      dto.reason = a.reason;
      return dto;
    });
    return {
      items: dtos,
      anomalies: dtos,
      nextCursor: result.nextCursor,
      from: result.from,
      to: result.to,
      bucketSize: result.bucketSize,
    };
  }
}
