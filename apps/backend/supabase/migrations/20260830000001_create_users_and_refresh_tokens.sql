-- Phase 3.1: Auth + Users — users and refresh_tokens
-- No Prisma, Supabase client only. Applied via `supabase db push` or direct psql.
-- Follows docs/PHASE3-IDENTITY-ARCHITECTURE.md §6.1 + §6.6 (reviewer-adjusted: token_version, HMAC refresh)

-- Enable pgcrypto for gen_random_uuid()
create extension if not exists "pgcrypto";

-- Helper to auto-update updated_at
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- users: global identity, soft-delete, token_version for future immediate JWT revocation
create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  email varchar(254) not null,
  display_name varchar(128),
  password_hash varchar(72) not null,
  email_verified_at timestamptz,
  token_version int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- Email is normalized to lowercase in application; unique index enforces case-insensitive uniqueness via lower()
create unique index if not exists users_email_unique on public.users (lower(email));
create index if not exists users_deleted_at_idx on public.users (deleted_at) where deleted_at is not null;

drop trigger if exists users_updated_at on public.users;
create trigger users_updated_at
  before update on public.users
  for each row execute function public.handle_updated_at();

-- refresh_tokens: opaque 256-bit refresh tokens stored as HMAC-SHA256 hex (not bcrypt)
-- token_hash = hex(hmac(pepper, rawToken))
create table if not exists public.refresh_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  token_hash varchar(128) not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

create unique index if not exists refresh_tokens_token_hash_unique on public.refresh_tokens (token_hash);
create index if not exists refresh_tokens_user_id_idx on public.refresh_tokens (user_id);
create index if not exists refresh_tokens_expires_at_idx on public.refresh_tokens (expires_at);

-- Helper view for active refresh tokens (optional, for debugging)
-- select * from public.refresh_tokens where revoked_at is null and expires_at > now();
