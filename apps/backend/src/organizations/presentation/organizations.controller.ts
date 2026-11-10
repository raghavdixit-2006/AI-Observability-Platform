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
import { OrgMembershipGuard } from './guards/org-membership.guard';
import { RolesGuard } from './guards/roles.guard';
import { JwtAuthGuard } from '../../auth/presentation/jwt-auth.guard';
import { OrganizationsService } from '../application/organizations.service';
import { OrganizationMembersService } from '../application/organization-members.service';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { UpdateOrganizationDto } from './dto/update-organization.dto';
import { AddMemberDto } from './dto/add-member.dto';
import { UpdateMemberRoleDto } from './dto/update-member-role.dto';

@Controller('organizations')
@UseGuards(JwtAuthGuard)
export class OrganizationsController {
  constructor(
    private readonly organizationsService: OrganizationsService,
    private readonly membersService: OrganizationMembersService,
  ) {}

  @Post()
  async create(
    @CurrentUser() user: JwtAuthContext,
    @Body() dto: CreateOrganizationDto,
  ) {
    const org = await this.organizationsService.create(user.userId, {
      name: dto.name,
      slug: dto.slug,
    });
    return org;
  }

  @Get()
  async list(@CurrentUser() user: JwtAuthContext) {
    const orgs = await this.organizationsService.listForUser(user.userId, true);
    return orgs;
  }

  @Get('default')
  async getDefault(@CurrentUser() user: JwtAuthContext) {
    return this.organizationsService.ensureDefaultOrganization(
      user.userId,
      user.email,
    );
  }

  @Get(':orgId')
  @UseGuards(OrgMembershipGuard)
  async get(
    @CurrentUser() user: JwtAuthContext,
    @Param('orgId', ParseUUIDPipe) orgId: string,
  ) {
    // Security: organization_id is verified via OrgMembershipGuard + service assertMembership
    const org = await this.organizationsService.get(orgId, user.userId);
    return org;
  }

  @Patch(':orgId')
  @UseGuards(OrgMembershipGuard, RolesGuard)
  @Roles('ADMIN')
  async update(
    @CurrentUser() user: JwtAuthContext,
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Body() dto: UpdateOrganizationDto,
  ) {
    const org = await this.organizationsService.update(orgId, user.userId, {
      name: dto.name,
      slug: dto.slug,
    });
    return org;
  }

  @Delete(':orgId')
  @UseGuards(OrgMembershipGuard, RolesGuard)
  @Roles('OWNER')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(
    @CurrentUser() user: JwtAuthContext,
    @Param('orgId', ParseUUIDPipe) orgId: string,
  ) {
    // Strict ownership: only OWNER can delete an organization
    await this.organizationsService.delete(orgId, user.userId);
    return;
  }

  // Members

  @Post(':orgId/members')
  @UseGuards(OrgMembershipGuard, RolesGuard)
  @Roles('ADMIN')
  async addMember(
    @CurrentUser() user: JwtAuthContext,
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Body() dto: AddMemberDto,
  ) {
    const member = await this.membersService.add(orgId, user.userId, {
      userId: dto.userId,
      role: dto.role,
    });
    return member;
  }

  @Get(':orgId/members')
  @UseGuards(OrgMembershipGuard)
  async listMembers(
    @CurrentUser() user: JwtAuthContext,
    @Param('orgId', ParseUUIDPipe) orgId: string,
  ) {
    const members = await this.membersService.list(orgId, user.userId);
    return members;
  }

  @Patch(':orgId/members/:userId')
  @UseGuards(OrgMembershipGuard, RolesGuard)
  @Roles('ADMIN')
  async changeRole(
    @CurrentUser() user: JwtAuthContext,
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('userId', ParseUUIDPipe) targetUserId: string,
    @Body() dto: UpdateMemberRoleDto,
  ) {
    const member = await this.membersService.changeRole(
      orgId,
      user.userId,
      targetUserId,
      dto.role,
    );
    return member;
  }

  @Delete(':orgId/members/:userId')
  @UseGuards(OrgMembershipGuard, RolesGuard)
  @Roles('ADMIN')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeMember(
    @CurrentUser() user: JwtAuthContext,
    @Param('orgId', ParseUUIDPipe) orgId: string,
    @Param('userId', ParseUUIDPipe) targetUserId: string,
  ) {
    await this.membersService.remove(orgId, user.userId, targetUserId);
    return;
  }
}
