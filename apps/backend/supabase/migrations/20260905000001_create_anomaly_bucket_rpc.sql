-- Phase 4.2: Bucket stats RPC for deterministic anomaly detection
-- Returns bucket-aggregated telemetry including zero-event buckets via generate_series
-- Follows docs/PHASE4.2-DESIGN.md §14

create or replace function public.get_telemetry_bucket_stats(
  p_organization_id uuid,
  p_project_id uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_bucket text -- '1 hour' | '6 hour' | '1 day'
) returns table(bucket timestamptz, total bigint, error_total bigint)
language plpgsql
stable
as $$
declare
  v_step interval;
  v_trunc_from timestamptz;
  v_trunc_to timestamptz;
begin
  if p_bucket = '1 hour' then
    v_step := interval '1 hour';
    v_trunc_from := date_trunc('hour', p_from);
    v_trunc_to := date_trunc('hour', p_to - interval '1 microsecond');
  elsif p_bucket = '6 hour' then
    v_step := interval '6 hour';
    -- floor to 6-hour boundary
    v_trunc_from := to_timestamp(floor(extract(epoch from p_from)/21600)*21600);
    v_trunc_to := to_timestamp(floor(extract(epoch from (p_to - interval '1 microsecond'))/21600)*21600);
  elsif p_bucket = '1 day' then
    v_step := interval '1 day';
    v_trunc_from := date_trunc('day', p_from);
    v_trunc_to := date_trunc('day', p_to - interval '1 microsecond');
  else
    raise exception 'Invalid bucket %', p_bucket;
  end if;

  -- If window is empty or invalid, return no rows
  if v_trunc_from > v_trunc_to then
    return;
  end if;

  return query
  with buckets as (
    select generate_series(v_trunc_from, v_trunc_to, v_step) as bucket
  ),
  agg as (
    select
      case
        when p_bucket = '1 hour' then date_trunc('hour', timestamp)
        when p_bucket = '6 hour' then to_timestamp(floor(extract(epoch from timestamp)/21600)*21600)
        else date_trunc('day', timestamp)
      end as b,
      count(*)::bigint as cnt,
      count(*) filter (where level in ('error','fatal'))::bigint as err
    from public.telemetry_events
    where organization_id = p_organization_id
      and project_id = p_project_id
      and timestamp >= p_from
      and timestamp < p_to
    group by 1
  )
  select
    b.bucket as bucket,
    coalesce(a.cnt, 0)::bigint as total,
    coalesce(a.err, 0)::bigint as error_total
  from buckets b
  left join agg a on a.b = b.bucket
  order by b.bucket asc;
end;
$$;

grant execute on function public.get_telemetry_bucket_stats(uuid, uuid, timestamptz, timestamptz, text) to service_role;
grant execute on function public.get_telemetry_bucket_stats(uuid, uuid, timestamptz, timestamptz, text) to authenticated;
