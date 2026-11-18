import type {
  CreateOrganizationData,
  Organization,
  UpdateOrganizationData,
} from './organization.entity';

export const ORGANIZATION_REPOSITORY = Symbol('ORGANIZATION_REPOSITORY');

export interface OrganizationRepository {
  create(data: CreateOrganizationData): Promise<Organization>;
  findById(id: string): Promise<Organization | null>;
  findBySlug(slug: string): Promise<Organization | null>;
  findByIds(ids: string[]): Promise<Organization[]>;
  update(
    id: string,
    data: UpdateOrganizationData,
  ): Promise<Organization | null>;
  softDelete(id: string): Promise<Organization | null>;
  // List is done via member repository for current user; no global list
}
