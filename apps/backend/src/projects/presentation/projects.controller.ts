import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { JwtAuthContext } from '../../common/context/request-context';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../auth/presentation/jwt-auth.guard';
import { OrgMembershipGuard } from '../../organizations/presentation/guards/org-membership.guard';
import { RolesGuard } from '../../organizations/presentation/guards/roles.guard';
import { ProjectScopeGuard } from './guards/project-scope.guard';
import { ProjectsService } from '../application/projects.service';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';

@Controller('organizations/:orgId/projects')
@UseGuards(JwtAuthGuard, OrgMembershipGuard)
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Post()
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  async create(
    @CurrentUser() user: JwtAuthContext,
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Body() dto: CreateProjectDto,
  ) {
    // organization_id comes from authenticated organization context (orgId param), not body
    const project = await this.projectsService.create(orgId, user.userId, {
      name: dto.name,
      slug: dto.slug,
      description: dto.description ?? null,
    });
    return project;
  }

  @Get()
  async list(
    @CurrentUser() user: JwtAuthContext,
    @Param('orgId', ParseUUIDPipe) orgId: string,
  ) {
    const projects = await this.projectsService.list(orgId, user.userId);
    return projects;
  }

  @Get(':projectId')
  @UseGuards(ProjectScopeGuard)
  async get(
    @CurrentUser() user: JwtAuthContext,
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ) {
    const project = await this.projectsService.get(
      orgId,
      projectId,
      user.userId,
    );
    return project;
  }

  @Patch(':projectId')
  @UseGuards(ProjectScopeGuard, RolesGuard)
  @Roles('ADMIN')
  async update(
    @CurrentUser() user: JwtAuthContext,
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: UpdateProjectDto,
  ) {
    const project = await this.projectsService.update(
      orgId,
      projectId,
      user.userId,
      {
        name: dto.name,
        slug: dto.slug,
        description: dto.description,
        status: dto.status,
      },
    );
    return project;
  }

  @Delete(':projectId')
  @UseGuards(ProjectScopeGuard, RolesGuard)
  @Roles('ADMIN')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(
    @CurrentUser() user: JwtAuthContext,
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ) {
    await this.projectsService.delete(orgId, projectId, user.userId);
    return;
  }
}
