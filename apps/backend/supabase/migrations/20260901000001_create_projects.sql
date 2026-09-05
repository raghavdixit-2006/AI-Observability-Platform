-- Phase 3.3: Projects — organization-scoped isolation boundary
-- Follows docs/PHASE3-IDENTITY-ARCHITECTURE.md §6.4 and Phase 3.3 prompt

-- projects: every project MUST belong to exactly one organization
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  name varchar(128) not null check (char_length(btrim(name)) > 0),
  slug varchar(64) not null check (slug ~ '^[a-z0-9-]+$'),
  description varchar(512),
  status varchar(16) not null default 'active' check (status in ('active','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- Active-project slug uniqueness scoped to organization (soft-delete aware)
create unique index if not exists projects_org_slug_unique
  on public.projects (organization_id, slug)
  where deleted_at is null;

-- Organization scope index (every query filters by organization_id)
create index if not exists projects_organization_id_idx
  on public.projects (organization_id)
  where deleted_at is null;

-- For listing all projects (admin) and for deleted filtering
create index if not exists projects_deleted_at_idx
  on public.projects (deleted_at)
  where deleted_at is not null;

create index if not exists projects_status_idx
  on public.projects (status)
  where deleted_at is null;

-- updated_at trigger (reuses handle_updated_at from 20260830)
drop trigger if exists projects_updated_at on public.projects;
create trigger projects_updated_at
  before update on public.projects
  for each row execute function public.handle_updated_at();
