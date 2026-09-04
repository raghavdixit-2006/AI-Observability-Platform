-- Phase 4.1: Analytics overview RPC — aggregates telemetry_events at query time
-- Tenant-scoped, window-bounded analytics for dashboard
-- Follows docs/PHASE4.1-DESIGN.md §10

create or replace function public.get_telemetry_analytics_overview(
  p_organization_id uuid,
  p_project_id uuid,
  p_from timestamptz,
  p_to timestamptz
) returns jsonb
language plpgsql
stable
as $$
declare
  v_window interval := p_to - p_from;
  v_total bigint;
  v_levels jsonb;
  v_services jsonb;
  v_timeline jsonb;
  v_error_rate double precision;
begin
  -- Guard: window validation is done in app layer; function assumes valid window
  -- Total
  select count(*) into v_total
  from public.telemetry_events
  where organization_id = p_organization_id
    and project_id = p_project_id
    and timestamp >= p_from
    and timestamp < p_to;

  -- Levels: always 5 keys, even when 0
  select jsonb_object_agg(lvl, cnt) into v_levels
  from (
    select lvl, coalesce(t.cnt, 0) as cnt
    from (values ('debug'),('info'),('warn'),('error'),('fatal')) as lvls(lvl)
    left join (
      select level, count(*)::int as cnt
      from public.telemetry_events
      where organization_id = p_organization_id
        and project_id = p_project_id
        and timestamp >= p_from
        and timestamp < p_to
      group by level
    ) t on t.level = lvls.lvl
  ) s;

  -- Services: top 20 by count desc
  select coalesce(jsonb_agg(s order by (s->>'count')::int desc), '[]'::jsonb) into v_services
  from (
    select jsonb_build_object('service', service, 'count', cnt, 'errorCount', error_cnt) as s
    from (
      select
        service,
        count(*)::int as cnt,
        count(*) filter (where level in ('error','fatal'))::int as error_cnt
      from public.telemetry_events
      where organization_id = p_organization_id
        and project_id = p_project_id
        and timestamp >= p_from
        and timestamp < p_to
      group by service
      order by cnt desc
      limit 20
    ) sub
  ) agg;

  -- Timeline: bucket size based on window
  if v_window <= interval '24 hours' then
    -- hourly
    select coalesce(jsonb_agg(t order by (t->>'timestamp')::timestamptz), '[]'::jsonb) into v_timeline
    from (
      select jsonb_build_object('timestamp', bucket, 'count', cnt, 'errorCount', error_cnt) as t
      from (
        select date_trunc('hour', timestamp) as bucket, count(*)::int as cnt, count(*) filter (where level in ('error','fatal'))::int as error_cnt
        from public.telemetry_events
        where organization_id = p_organization_id
          and project_id = p_project_id
          and timestamp >= p_from
          and timestamp < p_to
        group by bucket
        order by bucket asc
      ) g
    ) q;
  elsif v_window <= interval '7 days' then
    -- 6-hour: floor(epoch/21600)*21600
    select coalesce(jsonb_agg(t order by (t->>'timestamp')::timestamptz), '[]'::jsonb) into v_timeline
    from (
      select jsonb_build_object('timestamp', bucket, 'count', cnt, 'errorCount', error_cnt) as t
      from (
        select to_timestamp(floor(extract(epoch from timestamp)/21600)*21600) as bucket, count(*)::int as cnt, count(*) filter (where level in ('error','fatal'))::int as error_cnt
        from public.telemetry_events
        where organization_id = p_organization_id
          and project_id = p_project_id
          and timestamp >= p_from
          and timestamp < p_to
        group by bucket
        order by bucket asc
      ) g
    ) q;
  else
    -- daily
    select coalesce(jsonb_agg(t order by (t->>'timestamp')::timestamptz), '[]'::jsonb) into v_timeline
    from (
      select jsonb_build_object('timestamp', bucket, 'count', cnt, 'errorCount', error_cnt) as t
      from (
        select date_trunc('day', timestamp) as bucket, count(*)::int as cnt, count(*) filter (where level in ('error','fatal'))::int as error_cnt
        from public.telemetry_events
        where organization_id = p_organization_id
          and project_id = p_project_id
          and timestamp >= p_from
          and timestamp < p_to
        group by bucket
        order by bucket asc
      ) g
    ) q;
  end if;

  -- Error rate
  if v_total > 0 then
    v_error_rate := (coalesce((v_levels->>'error')::int,0) + coalesce((v_levels->>'fatal')::int,0))::double precision / v_total::double precision;
  else
    v_error_rate := 0;
  end if;

  return jsonb_build_object(
    'totalLogs', v_total,
    'levels', v_levels,
    'errorRate', v_error_rate,
    'services', v_services,
    'timeline', v_timeline
  );
end;
$$;

-- Allow service_role to execute (supabase-js uses service_role key)
-- No RLS needed; function enforces tenant scoping via where clause
grant execute on function public.get_telemetry_analytics_overview(uuid, uuid, timestamptz, timestamptz) to service_role;
grant execute on function public.get_telemetry_analytics_overview(uuid, uuid, timestamptz, timestamptz) to authenticated;
