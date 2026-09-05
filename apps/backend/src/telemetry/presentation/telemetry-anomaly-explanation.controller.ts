import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../auth/presentation/jwt-auth.guard';
import { OrgMembershipGuard } from '../../organizations/presentation/guards/org-membership.guard';
import { RolesGuard } from '../../organizations/presentation/guards/roles.guard';
import { ProjectScopeGuard } from '../../projects/presentation/guards/project-scope.guard';
import { AnomalyExplanationService } from '../application/anomaly-explanation.service';
import { AnomalyDto } from './dto/anomaly.dto';

@Controller('organizations/:orgId/projects/:projectId/anomalies/:anomalyId')
@UseGuards(JwtAuthGuard, OrgMembershipGuard, ProjectScopeGuard)
export class TelemetryAnomalyExplanationController {
  constructor(private readonly explanationService: AnomalyExplanationService) {}

  @Get('explanation')
  @UseGuards(RolesGuard)
  @Roles('VIEWER')
  async explain(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('anomalyId') anomalyId: string,
  ) {
    const { anomaly, explanation } =
      await this.explanationService.getExplanation(orgId, projectId, anomalyId);
    return {
      anomaly: AnomalyDto.fromDomain(anomaly),
      explanation,
    };
  }
}
