-- Phase 3.5C: Normalized telemetry persistence — append-only, idempotent via UNIQUE(project_id, event_id)
-- Follows docs/PHASE3.5C-DESIGN.md

-- telemetry_events: one row per NormalizedTelemetryEvent, tenant-scoped
create table if not exists public.telemetry_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  project_id uuid not null references public.projects(id) on delete restrict,
  event_id uuid not null,
  ingestion_id uuid not null,
  timestamp timestamptz not null,
  ingested_at timestamptz not null,
  level varchar(16) not null check (level in ('debug','info','warn','error','fatal')),
  message varchar(4096) not null,
  service varchar(64) not null,
  trace_id varchar(128),
  span_id varchar(128),
  attributes jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Idempotency: per-project eventId uniqueness
create unique index if not exists telemetry_events_project_event_unique
  on public.telemetry_events (project_id, event_id);

-- Query patterns (prompt minimum)
create index if not exists telemetry_events_project_timestamp
  on public.telemetry_events (project_id, timestamp desc);

create index if not exists telemetry_events_org_project_timestamp
  on public.telemetry_events (organization_id, project_id, timestamp desc);

create index if not exists telemetry_events_project_service_timestamp
  on public.telemetry_events (project_id, service, timestamp desc);

create index if not exists telemetry_events_project_level_timestamp
  on public.telemetry_events (project_id, level, timestamp desc);

-- Optional: ingestion correlation (useful for debugging batch)
create index if not exists telemetry_events_ingestion_id_idx
  on public.telemetry_events (ingestion_id);
