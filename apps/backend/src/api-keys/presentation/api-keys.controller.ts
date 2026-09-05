import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { JwtAuthContext } from '../../common/context/request-context';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../auth/presentation/jwt-auth.guard';
import { OrgMembershipGuard } from '../../organizations/presentation/guards/org-membership.guard';
import { RolesGuard } from '../../organizations/presentation/guards/roles.guard';
import { ProjectScopeGuard } from '../../projects/presentation/guards/project-scope.guard';
import { ApiKeysService } from '../application/api-keys.service';
import { CreateApiKeyDto } from './dto/create-api-key.dto';

@Controller('organizations/:orgId/projects/:projectId/api-keys')
@UseGuards(JwtAuthGuard, OrgMembershipGuard, ProjectScopeGuard)
export class ApiKeysController {
  constructor(private readonly apiKeysService: ApiKeysService) {}

  @Post()
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  async create(
    @CurrentUser() user: JwtAuthContext,
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: CreateApiKeyDto,
  ) {
    const { apiKey, rawKey } = await this.apiKeysService.create(
      orgId,
      projectId,
      user.userId,
      {
        name: dto.name,
        expiresAt: dto.expiresAt ?? null,
      },
    );

    // rawKey shown ONCE — never stored
    return {
      id: apiKey.id,
      prefix: apiKey.prefix,
      name: apiKey.name,
      projectId: apiKey.projectId,
      organizationId: apiKey.organizationId,
      expiresAt: apiKey.expiresAt,
      createdAt: apiKey.createdAt,
      rawKey,
    };
  }

  @Get()
  @UseGuards(RolesGuard)
  @Roles('VIEWER')
  async list(
    @CurrentUser() user: JwtAuthContext,
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ) {
    const keys = await this.apiKeysService.list(orgId, projectId, user.userId);
    // Never expose keyHash or rawKey
    return keys.map((k) => ({
      id: k.id,
      prefix: k.prefix,
      name: k.name,
      projectId: k.projectId,
      organizationId: k.organizationId,
      expiresAt: k.expiresAt,
      lastUsedAt: k.lastUsedAt,
      revokedAt: k.revokedAt,
      createdBy: k.createdBy,
      createdAt: k.createdAt,
    }));
  }

  @Delete(':apiKeyId')
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revoke(
    @CurrentUser() user: JwtAuthContext,
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('apiKeyId', ParseUUIDPipe) apiKeyId: string,
  ) {
    await this.apiKeysService.revoke(orgId, projectId, apiKeyId, user.userId);
    return;
  }

  @Post(':apiKeyId/rotate')
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  async rotate(
    @CurrentUser() user: JwtAuthContext,
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('apiKeyId', ParseUUIDPipe) apiKeyId: string,
  ) {
    const { apiKey, rawKey } = await this.apiKeysService.rotate(
      orgId,
      projectId,
      apiKeyId,
      user.userId,
    );
    return {
      id: apiKey.id,
      prefix: apiKey.prefix,
      name: apiKey.name,
      projectId: apiKey.projectId,
      organizationId: apiKey.organizationId,
      expiresAt: apiKey.expiresAt,
      createdAt: apiKey.createdAt,
      rawKey,
    };
  }
}
