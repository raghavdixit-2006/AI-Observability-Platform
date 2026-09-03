import type {
  CreateProjectData,
  Project,
  UpdateProjectData,
} from './project.entity';

export const PROJECT_REPOSITORY = Symbol('PROJECT_REPOSITORY');

export interface ProjectRepository {
  create(data: CreateProjectData): Promise<Project>;
  findByIdAndOrganization(
    id: string,
    organizationId: string,
  ): Promise<Project | null>;
  findBySlugAndOrganization(
    slug: string,
    organizationId: string,
  ): Promise<Project | null>;
  listByOrganization(organizationId: string): Promise<Project[]>;
  update(
    id: string,
    organizationId: string,
    data: UpdateProjectData,
  ): Promise<Project | null>;
  softDelete(id: string, organizationId: string): Promise<Project | null>;
}
