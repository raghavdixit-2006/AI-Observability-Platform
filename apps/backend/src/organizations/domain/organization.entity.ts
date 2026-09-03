export interface Organization {
  id: string;
  name: string;
  slug: string;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export interface CreateOrganizationData {
  name: string;
  slug: string;
}

export interface UpdateOrganizationData {
  name?: string;
  slug?: string;
}
