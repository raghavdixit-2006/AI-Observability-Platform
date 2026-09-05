-- Phase 4.4: Persistent anomaly storage — deterministic detector output
-- Follows docs/PHASE4.4-DESIGN.md

create table if not exists public.anomalies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  project_id uuid not null references public.projects(id) on delete restrict,
  anomaly_id varchar(64) not null check (anomaly_id ~ '^[a-f0-9]{64}$'),
  timestamp timestamptz not null,
  metric varchar(32) not null check (metric in ('log_volume','error_rate')),
  value double precision not null,
  baseline_mean double precision not null,
  baseline_stddev double precision not null,
  z_score double precision not null,
  direction varchar(16) not null check (direction in ('spike','drop')),
  severity varchar(16) not null check (severity in ('medium','high','critical')),
  reason varchar(512) not null,
  created_at timestamptz not null default now()
);

-- Tenant-scoped uniqueness: same anomaly_id can exist in different projects/orgs, but not twice per project
create unique index if not exists anomalies_project_anomaly_unique
  on public.anomalies (project_id, anomaly_id);

-- Query patterns for list API
create index if not exists anomalies_org_project_timestamp
  on public.anomalies (organization_id, project_id, timestamp desc);

create index if not exists anomalies_project_severity_timestamp
  on public.anomalies (project_id, severity, timestamp desc);

create index if not exists anomalies_project_metric_timestamp
  on public.anomalies (project_id, metric, timestamp desc);
