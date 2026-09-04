-- Phase 5.0: Incident persistence — actionable operational incidents from anomalies
-- Follows docs/PHASE5.0-DESIGN.md

create table if not exists public.incidents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  project_id uuid not null references public.projects(id) on delete restrict,
  title text not null,
  description text,
  status text not null check (status in ('OPEN','ACKNOWLEDGED','RESOLVED')),
  severity text not null check (severity in ('MEDIUM','HIGH','CRITICAL')),
  metric text not null check (metric in ('log_volume','error_rate')),
  direction text not null check (direction in ('spike','drop')),
  started_at timestamptz not null,
  last_seen_at timestamptz not null,
  anomaly_count integer not null default 1,
  resolved_at timestamptz,
  acknowledged_at timestamptz,
  acknowledged_by uuid references public.users(id) on delete set null,
  resolved_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Query patterns for list API
create index if not exists incidents_org_project_status_last_seen
  on public.incidents (organization_id, project_id, status, last_seen_at desc);

create index if not exists incidents_org_project_severity_last_seen
  on public.incidents (organization_id, project_id, severity, last_seen_at desc);

create index if not exists incidents_org_project_started_at
  on public.incidents (organization_id, project_id, started_at desc);

-- For correlation lookup: find active incident matching metric/direction within window
create index if not exists incidents_org_project_status_metric_direction_last_seen
  on public.incidents (organization_id, project_id, status, metric, direction, last_seen_at desc);
