-- ML Phase 2: Telemetry Classifications — ML log classifier enrichment
-- Follows docs/ML-PHASE2-INTEGRATION-DESIGN.md §6

create table if not exists public.telemetry_classifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  project_id uuid not null references public.projects(id) on delete restrict,
  event_id uuid not null,
  model_name varchar(64) not null default 'log-classifier',
  model_version varchar(32) not null default '1.0.0',
  classification varchar(16) not null check (classification in ('ERROR', 'NON_ERROR')),
  is_error boolean not null,
  confidence numeric(5, 4) not null check (confidence >= 0.0000 and confidence <= 1.0000),
  latency_ms integer not null default 0,
  classified_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- Idempotency: per-project, per-event, per-model version uniqueness
-- Also serves as the index for queries filtering on (project_id, event_id)
create unique index if not exists telemetry_classifications_event_model_unique
  on public.telemetry_classifications (project_id, event_id, model_name, model_version);

-- Time-series classification index for analytics and filtering
create index if not exists telemetry_classifications_project_classified_at_idx
  on public.telemetry_classifications (project_id, classified_at desc);

create index if not exists telemetry_classifications_org_project_classified_at_idx
  on public.telemetry_classifications (organization_id, project_id, classified_at desc);
