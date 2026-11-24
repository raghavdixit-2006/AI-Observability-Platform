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
import { ErrorNotificationService } from '../../notifications/application/error-notification.service';
import { QueryLogsDto } from './dto/query-logs.dto';
import { PredictLogDto } from './dto/predict-log.dto';
import { TelemetryQueryService } from '../application/telemetry-query.service';
import { LogPredictionService } from '../application/log-prediction.service';
import { PinoLogger } from 'nestjs-pino';

@Controller('organizations/:orgId/projects/:projectId/logs')
@UseGuards(JwtAuthGuard, OrgMembershipGuard, ProjectScopeGuard)
export class TelemetryQueryController {
  constructor(
    private readonly queryService: TelemetryQueryService,
    private readonly predictionService: LogPredictionService,
    private readonly errorNotificationService: ErrorNotificationService,
    private readonly logger: PinoLogger,
  ) {
    logger.setContext(TelemetryQueryController.name);
  }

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
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: PredictLogDto,
  ) {
    const result = await this.predictionService.predict(dto.message);

    // Manual predictions are an explicit test of the classifier, so an ERROR
    // result should alert the owner just like an ingested ERROR would. The
    // notification service applies the same per-project cooldown.
    if (result.isError) {
      void this.errorNotificationService
        .notify({
          organizationId: orgId,
          projectId,
          service: 'manual-prediction',
          level: 'error',
          message: dto.message,
          classification: result.classification,
          confidence: result.confidence,
          detectedAt: new Date().toISOString(),
          source: 'manual',
        })
        .catch((error: unknown) => {
          const reason = error instanceof Error ? error.message : String(error);
          this.logger.error(
            { organizationId: orgId, projectId, reason },
            'Error alert notification failed',
          );
        });
    }

    return result;
  }
}
