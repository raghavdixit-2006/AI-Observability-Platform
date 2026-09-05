import type { ProjectStatus } from './project-status';

export interface Project {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  description: string | null;
  status: ProjectStatus;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export interface CreateProjectData {
  organizationId: string;
  name: string;
  slug: string;
  description?: string | null;
  status?: ProjectStatus;
}

export interface UpdateProjectData {
  name?: string;
  slug?: string;
  description?: string | null;
  status?: ProjectStatus;
}
