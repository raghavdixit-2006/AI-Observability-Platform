-- Phase 3.3+: Add created_by column to projects table to support ownership rules
alter table public.projects
  add column if not exists created_by uuid references public.users(id) on delete set null;

create index if not exists projects_created_by_idx
  on public.projects (created_by)
  where deleted_at is null;

