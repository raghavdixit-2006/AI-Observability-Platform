-- Phase 3.4: API Keys — project-scoped, prefix + HMAC, never raw
-- Follows docs/PHASE3-IDENTITY-ARCHITECTURE.md §6.5 and Phase 3.4 prompt

-- api_keys: belongs to exactly one project (and denormalized organization_id for fast guard)
create table if not exists public.api_keys (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete restrict,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  prefix varchar(16) not null,
  key_hash varchar(128) not null,
  name varchar(64) not null check (char_length(btrim(name)) > 0),
  expires_at timestamptz,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_by uuid not null references public.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Prefix is the lookup key — unique, indexed (visible identifier, not secret)
create unique index if not exists api_keys_prefix_unique
  on public.api_keys (prefix)
  where revoked_at is null;

-- Keep uniqueness even for revoked to prevent reuse, but allow same prefix after hard delete
-- The above partial index allows reuse after revoke; we want global uniqueness, so also:
create unique index if not exists api_keys_prefix_global_unique
  on public.api_keys (prefix);

-- Project scope indexes (every query filters by organization_id + project_id)
create index if not exists api_keys_project_id_idx
  on public.api_keys (project_id)
  where revoked_at is null;

create index if not exists api_keys_organization_id_idx
  on public.api_keys (organization_id)
  where revoked_at is null;

-- Revoked/expired filtering
create index if not exists api_keys_revoked_at_idx
  on public.api_keys (revoked_at)
  where revoked_at is not null;

create index if not exists api_keys_expires_at_idx
  on public.api_keys (expires_at)
  where expires_at is not null;

-- For listing by creator
create index if not exists api_keys_created_by_idx
  on public.api_keys (created_by);

-- updated_at trigger
drop trigger if exists api_keys_updated_at on public.api_keys;
create trigger api_keys_updated_at
  before update on public.api_keys
  for each row execute function public.handle_updated_at();
