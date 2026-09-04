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
import { QueryAnalyticsDto } from './dto/query-analytics.dto';
import { TelemetryAnalyticsService } from '../application/telemetry-analytics.service';

@Controller('organizations/:orgId/projects/:projectId/analytics')
@UseGuards(JwtAuthGuard, OrgMembershipGuard, ProjectScopeGuard)
export class TelemetryAnalyticsController {
  constructor(private readonly analyticsService: TelemetryAnalyticsService) {}

  @Get('overview')
  @UseGuards(RolesGuard)
  @Roles('VIEWER')
  async overview(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Query() query: QueryAnalyticsDto,
  ) {
    return this.analyticsService.getOverview(orgId, projectId, {
      from: query.from,
      to: query.to,
    });
  }
}
