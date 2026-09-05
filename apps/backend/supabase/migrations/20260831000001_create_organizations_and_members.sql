-- Phase 3.2: Organizations + Memberships
-- Follows docs/PHASE3-IDENTITY-ARCHITECTURE.md §6.2 + §6.3 (reviewer-adjusted, minimal foundation)
-- No Prisma, Supabase client only. Applied via `supabase db push` or direct psql.

-- organizations: tenant boundary
create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name varchar(128) not null check (char_length(btrim(name)) > 0),
  slug varchar(64) not null check (slug ~ '^[a-z0-9-]+$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create unique index if not exists organizations_slug_unique on public.organizations (slug) where deleted_at is null;
create index if not exists organizations_deleted_at_idx on public.organizations (deleted_at) where deleted_at is not null;

drop trigger if exists organizations_updated_at on public.organizations;
create trigger organizations_updated_at
  before update on public.organizations
  for each row execute function public.handle_updated_at();

-- organization_members: user ↔ organization, exactly 4 roles, composite PK
create table if not exists public.organization_members (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  role varchar(16) not null check (role in ('OWNER','ADMIN','MEMBER','VIEWER')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create index if not exists organization_members_user_id_idx on public.organization_members (user_id);
create index if not exists organization_members_organization_id_idx on public.organization_members (organization_id);
create index if not exists organization_members_role_idx on public.organization_members (role);

drop trigger if exists organization_members_updated_at on public.organization_members;
create trigger organization_members_updated_at
  before update on public.organization_members
  for each row execute function public.handle_updated_at();
