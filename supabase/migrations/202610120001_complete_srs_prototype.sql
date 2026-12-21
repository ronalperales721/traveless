-- Upgrade Traveless schema & RPCs to satisfy SRS (RF-05..RF-30, RN-03) and Prototype screens.
-- Follows AGENTS.md SQL conventions (v_ locals, p_ params, qualified table aliases).
begin;

-- 1. Allow verified local WebP/PNG/JPG/SVG destination photography under /images/destinations/ or /images/titicaca/.
do $$
declare v_con text;
begin
  for v_con in
    select c.conname
    from pg_catalog.pg_constraint c
    where c.conrelid = 'public.destinations'::regclass
      and c.contype = 'c'
      and pg_catalog.pg_get_constraintdef(c.oid) like '%image_path%'
  loop
    execute format('alter table public.destinations drop constraint %I', v_con);
  end loop;
end $$;

alter table public.destinations
  add constraint destinations_image_path_check
  check (image_path ~ '^/images/(destinations|titicaca)/[a-z0-9-]+[.](svg|webp|jpg|png)$');

-- 2. Enforce RN-03 / RF-12: maximum 8 passengers per reservation in reserve_departure.
create or replace function public.reserve_departure(p_departure uuid, p_passengers integer, p_key uuid)
returns public.reservations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trip public.departures;
  v_result public.reservations;
  v_taken bigint;
  v_instant timestamptz;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Read committed required' using errcode = '22023';
  end if;
  if p_departure is null or p_key is null or p_passengers is null or p_passengers < 1 or p_passengers > 8 then
    raise exception 'Invalid reservation' using errcode = '22023';
  end if;
  -- Serializes operation keys across different departures for this tourist only.
  perform 1 from public.profiles pr where pr.id = auth.uid() and pr.role = 'tourist' for update;
  if not found then
    raise exception 'Tourist required' using errcode = '42501';
  end if;
  select r.* into v_result
  from public.reservations r
  where r.tourist_id = auth.uid() and r.operation_key = p_key;
  if found then
    if v_result.departure_id <> p_departure or v_result.passengers <> p_passengers then
      raise exception 'Operation key conflict' using errcode = 'PT409';
    end if;
    return v_result;
  end if;
  select d.* into v_trip
  from public.departures d
  where d.id = p_departure and d.published
  for update;
  if not found then
    raise exception 'Departure not found' using errcode = 'P0002';
  end if;
  perform 1 from public.profiles pr where pr.id = v_trip.owner_id and pr.role = 'operator' for share;
  if not found then
    raise exception 'Departure unavailable' using errcode = 'PT409';
  end if;
  perform 1 from public.boats b where b.id = v_trip.boat_id and b.owner_id = v_trip.owner_id and b.capacity >= v_trip.capacity for share;
  if not found then
    raise exception 'Boat unavailable' using errcode = 'PT409';
  end if;
  perform 1
  from public.tours t
  join public.destinations dest on dest.slug = t.destination_slug
  where t.id = v_trip.tour_id and t.owner_id = v_trip.owner_id and dest.published
  for share of t, dest;
  if not found then
    raise exception 'Destination unavailable' using errcode = 'PT409';
  end if;
  perform 1
  from public.boat_permits bp
  where bp.boat_id = v_trip.boat_id
    and bp.owner_id = v_trip.owner_id
    and bp.status = 'approved'
    and bp.expires_on >= greatest((clock_timestamp() at time zone 'America/Lima')::date, (v_trip.ends_at at time zone 'America/Lima')::date)
  order by bp.id
  limit 1
  for share;
  if not found then
    raise exception 'Valid approved permit required' using errcode = 'PT409';
  end if;
  v_instant := clock_timestamp();
  if v_trip.starts_at <= v_instant then
    raise exception 'Departure started' using errcode = 'PT409';
  end if;
  select coalesce(sum(r.passengers), 0) into v_taken
  from public.reservations r
  where r.departure_id = v_trip.id
    and public.reservation_holds_seats(r.status, r.expires_at, v_instant);
  if v_taken + p_passengers > v_trip.capacity then
    raise exception 'Not enough seats' using errcode = 'PT409';
  end if;
  if v_trip.total_cents::bigint * p_passengers > 2147483647 then
    raise exception 'Total too large' using errcode = '22023';
  end if;
  insert into public.reservations (
    tourist_id, departure_id, operation_key, passengers, charges,
    unit_price_cents, total_cents, created_at, expires_at
  )
  values (
    auth.uid(), v_trip.id, p_key, p_passengers, v_trip.charges,
    v_trip.total_cents, v_trip.total_cents * p_passengers, v_instant, v_instant + interval '15 minutes'
  )
  returning * into v_result;
  return v_result;
end $$;

revoke all on function public.reserve_departure(uuid, integer, uuid) from public, anon;
grant execute on function public.reserve_departure(uuid, integer, uuid) to authenticated;

-- 3. Enrich public_departures projection with destination slug/photo, vessel safety equipment, DICAPI permit validity and live seat count (no operator UUIDs or document paths).
create or replace function public.public_departures(p_lang text default 'es')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_lang is null or p_lang not in ('es', 'en') then
    raise exception 'Invalid language' using errcode = '22023';
  end if;
  return coalesce((
    select jsonb_agg(listing.data order by listing.starts_at, listing.id)
    from (
      select
        d.id,
        d.starts_at,
        jsonb_build_object(
          'id', d.id,
          'starts_at', d.starts_at,
          'ends_at', d.ends_at,
          'capacity', d.capacity,
          'available_seats', greatest(
            0,
            d.capacity - coalesce((
              select sum(r.passengers)
              from public.reservations r
              where r.departure_id = d.id
                and public.reservation_holds_seats(r.status, r.expires_at, statement_timestamp())
            ), 0)
          ),
          'tour', case when p_lang = 'es' then t.name_es else t.name_en end,
          'duration_minutes', t.duration_minutes,
          'destination_slug', dest.slug,
          'destination', case when p_lang = 'es' then dest.name_es else dest.name_en end,
          'destination_description', case when p_lang = 'es' then dest.description_es else dest.description_en end,
          'image_path', dest.image_path,
          'image_alt', case when p_lang = 'es' then dest.image_alt_es else dest.image_alt_en end,
          'boat_name', b.name,
          'boat_kind', b.kind,
          'boat_life_jackets', b.life_jackets,
          'boat_oxygen', b.oxygen,
          'boat_radio', b.radio,
          'permit_expires_on', (
            select max(bp.expires_on)
            from public.boat_permits bp
            where bp.boat_id = d.boat_id
              and bp.owner_id = d.owner_id
              and bp.status = 'approved'
              and bp.expires_on >= greatest((statement_timestamp() at time zone 'America/Lima')::date, (d.ends_at at time zone 'America/Lima')::date)
          ),
          'currency', 'PEN',
          'price_per_passenger_cents', d.total_cents,
          'charges', d.charges,
          'external_costs_notice', case
            when p_lang = 'es' then 'Los cargos externos y opcionales no se cobran aquí. Confirma los posibles cargos de balsa y traslado periférico antes de viajar.'
            else 'External and optional charges are not collected here. Confirm possible raft and peripheral transfer charges before travelling.'
          end
        ) as data
      from public.departures d
      join public.tours t on t.id = d.tour_id
      join public.boats b on b.id = d.boat_id
      join public.destinations dest on dest.slug = t.destination_slug
      join public.profiles p on p.id = d.owner_id
      where d.published
        and d.starts_at > statement_timestamp()
        and dest.published
        and p.role = 'operator'
        and b.capacity >= d.capacity
        and exists (
          select 1
          from public.boat_permits bp
          where bp.boat_id = d.boat_id
            and bp.owner_id = d.owner_id
            and bp.status = 'approved'
            and bp.expires_on >= greatest((statement_timestamp() at time zone 'America/Lima')::date, (d.ends_at at time zone 'America/Lima')::date)
        )
      order by d.starts_at, d.id
      limit 100
    ) listing
  ), '[]'::jsonb);
end $$;

revoke all on function public.public_departures(text) from public;
grant execute on function public.public_departures(text) to anon, authenticated;

-- 4. Enrich boarding_manifest with capacity & vessel/route summary for RF-28 safe capacity indicator.
create or replace function public.boarding_manifest(p_departure uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trip public.departures;
  v_boat public.boats;
  v_tour public.tours;
  v_dest public.destinations;
  v_entries jsonb;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Read committed required' using errcode = '22023';
  end if;
  select d.* into v_trip
  from public.departures d
  where d.id = p_departure and d.owner_id = auth.uid()
  for share;
  if not found then
    raise exception 'Departure not found' using errcode = 'P0002';
  end if;
  perform 1 from public.profiles p where p.id = auth.uid() and p.role = 'operator' for share;
  if not found then
    raise exception 'Operator required' using errcode = '42501';
  end if;
  select b.* into v_boat from public.boats b where b.id = v_trip.boat_id;
  select t.* into v_tour from public.tours t where t.id = v_trip.tour_id;
  select dest.* into v_dest from public.destinations dest where dest.slug = v_tour.destination_slug;
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'ticket_code', tk.code,
        'passengers', r.passengers,
        'label', 'Grupo confirmado',
        'boarded_at', bd.boarded_at
      )
      order by tk.code
    ),
    '[]'::jsonb
  )
  into v_entries
  from public.tickets tk
  join public.reservations r on r.id = tk.reservation_id
  left join public.boardings bd on bd.reservation_id = r.id
  where r.departure_id = v_trip.id and r.status = 'confirmed';
  return jsonb_build_object(
    'departure_id', v_trip.id,
    'schema_version', 1,
    'downloaded_at', clock_timestamp(),
    'starts_at', v_trip.starts_at,
    'ends_at', v_trip.ends_at,
    'capacity', v_trip.capacity,
    'boat_name', v_boat.name,
    'boat_capacity', v_boat.capacity,
    'tour_name', v_tour.name_es,
    'destination_name', v_dest.name_es,
    'tickets', v_entries
  );
end $$;

revoke all on function public.boarding_manifest(uuid) from public, anon;
grant execute on function public.boarding_manifest(uuid) to authenticated;

-- 5. Operator departure listing with occupancy & immutability flags (no tourist PII).
create or replace function public.operator_departures()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select p.role from public.profiles p where p.id = auth.uid()) is distinct from 'operator' then
    raise exception 'Operator required' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(row_data.payload order by row_data.starts_at desc, row_data.id)
    from (
      select
        d.id,
        d.starts_at,
        jsonb_build_object(
          'id', d.id,
          'owner_id', d.owner_id,
          'tour_id', d.tour_id,
          'boat_id', d.boat_id,
          'starts_at', d.starts_at,
          'ends_at', d.ends_at,
          'capacity', d.capacity,
          'charges', d.charges,
          'total_cents', d.total_cents,
          'published', d.published,
          'completed_at', d.completed_at,
          'reserved_seats', coalesce((
            select sum(r.passengers)
            from public.reservations r
            where r.departure_id = d.id
              and public.reservation_holds_seats(r.status, r.expires_at, statement_timestamp())
          ), 0),
          'confirmed_seats', coalesce((
            select sum(r.passengers)
            from public.reservations r
            where r.departure_id = d.id and r.status = 'confirmed'
          ), 0),
          'has_reservations', exists(
            select 1 from public.reservations r where r.departure_id = d.id
          )
        ) as payload
      from public.departures d
      where d.owner_id = auth.uid()
      order by d.starts_at desc, d.id
      limit 100
    ) row_data
  ), '[]'::jsonb);
end $$;

revoke all on function public.operator_departures() from public, anon;
grant execute on function public.operator_departures() to authenticated;

-- 6. Allow operators to edit or publish departures ONLY when unreserved and uncompleted (RF-24 / CA-05).
create or replace function public.update_departure(
  p_departure uuid,
  p_tour uuid,
  p_boat uuid,
  p_starts timestamptz,
  p_capacity integer,
  p_charges jsonb,
  p_published boolean
)
returns public.departures
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.departures;
  v_trip public.tours;
  v_boat public.boats;
  v_finish timestamptz;
  v_result public.departures;
begin
  if (select p.role from public.profiles p where p.id = auth.uid()) is distinct from 'operator' then
    raise exception 'Operator required' using errcode = '42501';
  end if;
  select d.* into v_existing
  from public.departures d
  where d.id = p_departure and d.owner_id = auth.uid()
  for update;
  if not found then
    raise exception 'Departure not found' using errcode = 'P0002';
  end if;
  if v_existing.completed_at is not null then
    raise exception 'Completed departure is immutable' using errcode = 'PT409';
  end if;
  if exists(select 1 from public.reservations r where r.departure_id = v_existing.id) then
    raise exception 'Reserved departure is immutable' using errcode = 'PT409';
  end if;
  select t.* into v_trip from public.tours t where t.id = p_tour and t.owner_id = auth.uid();
  if not found then
    raise exception 'Tour not found' using errcode = 'P0002';
  end if;
  select b.* into v_boat from public.boats b where b.id = p_boat and b.owner_id = auth.uid() for update;
  if not found then
    raise exception 'Boat not found' using errcode = 'P0002';
  end if;
  if p_capacity is null or p_capacity < 1 or p_capacity > v_boat.capacity
    or p_starts is null or not isfinite(p_starts) or p_starts <= now() or p_published is null then
    raise exception 'Invalid capacity or schedule' using errcode = '22023';
  end if;
  v_finish := p_starts + make_interval(mins => v_trip.duration_minutes);
  if p_published and (
    not exists(select 1 from public.destinations dest where dest.slug = v_trip.destination_slug and dest.published)
    or not exists(
      select 1 from public.boat_permits bp
      where bp.boat_id = p_boat
        and bp.owner_id = auth.uid()
        and bp.status = 'approved'
        and bp.expires_on >= greatest((now() at time zone 'America/Lima')::date, (v_finish at time zone 'America/Lima')::date)
    )
  ) then
    raise exception 'Published destination and valid approved permit required' using errcode = '22023';
  end if;
  update public.departures as d
  set tour_id = p_tour,
      boat_id = p_boat,
      starts_at = p_starts,
      ends_at = v_finish,
      capacity = p_capacity,
      charges = p_charges,
      published = p_published
  where d.id = v_existing.id
  returning d.* into v_result;
  return v_result;
end $$;

revoke all on function public.update_departure(uuid, uuid, uuid, timestamptz, integer, jsonb, boolean) from public, anon;
grant execute on function public.update_departure(uuid, uuid, uuid, timestamptz, integer, jsonb, boolean) to authenticated;

-- 7. Administrator permit listing with boat summary (RF-30 / RN-11) without widening boats RLS.
create or replace function public.admin_permits()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select p.role from public.profiles p where p.id = auth.uid()) is distinct from 'administrator' then
    raise exception 'Administrator required' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(item.payload order by item.pending_rank, item.created_at desc)
    from (
      select
        case when bp.status = 'pending' then 0 else 1 end as pending_rank,
        bp.created_at,
        jsonb_build_object(
          'id', bp.id,
          'boat_id', bp.boat_id,
          'owner_id', bp.owner_id,
          'boat_name', b.name,
          'boat_kind', b.kind,
          'boat_capacity', b.capacity,
          'boat_life_jackets', b.life_jackets,
          'boat_oxygen', b.oxygen,
          'boat_radio', b.radio,
          'expires_on', bp.expires_on,
          'mime_type', bp.mime_type,
          'byte_size', bp.byte_size,
          'status', bp.status,
          'created_at', bp.created_at,
          'reviewed_at', bp.reviewed_at
        ) as payload
      from public.boat_permits bp
      join public.boats b on b.id = bp.boat_id
      order by pending_rank, bp.created_at desc
      limit 100
    ) item
  ), '[]'::jsonb);
end $$;

revoke all on function public.admin_permits() from public, anon;
grant execute on function public.admin_permits() to authenticated;

commit;
