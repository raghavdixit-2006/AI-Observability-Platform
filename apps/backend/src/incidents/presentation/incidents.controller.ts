import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { JwtAuthContext } from '../../common/context/request-context';
import { JwtAuthGuard } from '../../auth/presentation/jwt-auth.guard';
import { OrgMembershipGuard } from '../../organizations/presentation/guards/org-membership.guard';
import { RolesGuard } from '../../organizations/presentation/guards/roles.guard';
import { ProjectScopeGuard } from '../../projects/presentation/guards/project-scope.guard';
import { IncidentsService } from '../application/incidents.service';
import { QueryIncidentsDto } from './dto/query-incidents.dto';
import { IncidentDto } from './dto/incidents.dto';

@Controller('organizations/:orgId/projects/:projectId/incidents')
@UseGuards(JwtAuthGuard, OrgMembershipGuard, ProjectScopeGuard)
export class IncidentsController {
  constructor(private readonly incidentsService: IncidentsService) {}

  @Get()
  @UseGuards(RolesGuard)
  @Roles('VIEWER')
  async list(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Query() query: QueryIncidentsDto,
  ) {
    const result = await this.incidentsService.list(orgId, projectId, {
      from: query.from,
      to: query.to,
      status: query.status,
      severity: query.severity,
      cursor: query.cursor,
      limit: query.limit,
    });
    return {
      items: result.items.map(IncidentDto.fromEntity),
      nextCursor: result.nextCursor,
    };
  }

  @Get(':incidentId')
  @UseGuards(RolesGuard)
  @Roles('VIEWER')
  async getOne(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('incidentId', ParseUUIDPipe) incidentId: string,
  ) {
    const incident = await this.incidentsService.findById(orgId, projectId, incidentId);
    return IncidentDto.fromEntity(incident);
  }

  @Post(':incidentId/acknowledge')
  @UseGuards(RolesGuard)
  @Roles('MEMBER')
  async acknowledge(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('incidentId', ParseUUIDPipe) incidentId: string,
    @CurrentUser() user: JwtAuthContext,
  ) {
    const incident = await this.incidentsService.acknowledge(orgId, projectId, incidentId, user.userId);
    return IncidentDto.fromEntity(incident);
  }

  @Post(':incidentId/resolve')
  @UseGuards(RolesGuard)
  @Roles('MEMBER')
  async resolve(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('incidentId', ParseUUIDPipe) incidentId: string,
    @CurrentUser() user: JwtAuthContext,
  ) {
    const incident = await this.incidentsService.resolve(orgId, projectId, incidentId, user.userId);
    return IncidentDto.fromEntity(incident);
  }

  @Post(':incidentId/reopen')
  @UseGuards(RolesGuard)
  @Roles('MEMBER')
  async reopen(
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('incidentId', ParseUUIDPipe) incidentId: string,
    @CurrentUser() user: JwtAuthContext,
  ) {
    const incident = await this.incidentsService.reopen(orgId, projectId, incidentId, user.userId);
    return IncidentDto.fromEntity(incident);
  }
}
