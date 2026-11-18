import type { ProjectStatus } from './project-status';

export interface Project {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  description: string | null;
  status: ProjectStatus;
  createdBy?: string | null;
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
  createdBy?: string | null;
}

export interface UpdateProjectData {
  name?: string;
  slug?: string;
  description?: string | null;
  status?: ProjectStatus;
}
