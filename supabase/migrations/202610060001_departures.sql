begin;
create function public.fare_total(charges jsonb) returns integer
language plpgsql immutable set search_path='' as $$
declare item jsonb; total bigint:=0; included integer:=0;
begin
  if charges is null or jsonb_typeof(charges)<>'array' then raise exception 'Invalid charges' using errcode='22023'; end if;
  if jsonb_array_length(charges) not between 1 and 20 then raise exception 'Invalid charge count' using errcode='22023'; end if;
  for item in select value from jsonb_array_elements(charges) loop
    if jsonb_typeof(item)<>'object' or item-array['kind','label_es','label_en','amount_cents']<>'{}'::jsonb
      or coalesce(item->>'kind','') not in ('included','external','optional')
      or coalesce(jsonb_typeof(item->'label_es'),'')<>'string' or coalesce(jsonb_typeof(item->'label_en'),'')<>'string'
      or length(trim(item->>'label_es')) not between 1 and 200 or length(trim(item->>'label_en')) not between 1 and 200
      or not (item ? 'amount_cents') then raise exception 'Invalid charge' using errcode='22023'; end if;
    if item->'amount_cents'<>'null'::jsonb then
      if jsonb_typeof(item->'amount_cents')<>'number' or (item->>'amount_cents') !~ '^[0-9]+$'
        or (item->>'amount_cents')::numeric>2147483647 then raise exception 'Invalid cents' using errcode='22023'; end if;
    elsif item->>'kind'='included' then raise exception 'Included price required' using errcode='22023'; end if;
    if item->>'kind'='included' then total:=total+(item->>'amount_cents')::bigint; included:=included+1; end if;
  end loop;
  if included=0 or total not between 1 and 2147483647 then raise exception 'Invalid total' using errcode='22023'; end if;
  return total::integer;
end $$;
revoke all on function public.fare_total(jsonb) from public,anon;
grant execute on function public.fare_total(jsonb) to authenticated;

create table public.tours (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id),
  destination_slug text not null references public.destinations(slug),
  name_es text not null check(length(trim(name_es)) between 1 and 120),
  name_en text not null check(length(trim(name_en)) between 1 and 120),
  duration_minutes integer not null check(duration_minutes between 1 and 10080)
);
create index tours_owner_idx on public.tours(owner_id);
alter table public.tours enable row level security;
revoke all on public.tours from anon,authenticated;
grant select on public.tours to authenticated;
grant insert(owner_id,destination_slug,name_es,name_en,duration_minutes) on public.tours to authenticated;
create policy tours_owner on public.tours for all to authenticated
using(owner_id=(select auth.uid()) and exists(select 1 from public.profiles where id=(select auth.uid()) and role='operator'))
with check(owner_id=(select auth.uid()) and exists(select 1 from public.profiles where id=(select auth.uid()) and role='operator'));

create table public.departures (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id),
  tour_id uuid not null references public.tours(id),
  boat_id uuid not null references public.boats(id),
  starts_at timestamptz not null check(isfinite(starts_at)),
  ends_at timestamptz not null check(isfinite(ends_at) and ends_at>starts_at),
  capacity integer not null check(capacity>0),
  charges jsonb not null,
  total_cents integer generated always as (public.fare_total(charges)) stored,
  published boolean not null default false
);
create index departures_owner_idx on public.departures(owner_id);
create index departures_boat_idx on public.departures(boat_id);
create index departures_public_idx on public.departures(starts_at) where published;
alter table public.departures enable row level security;
revoke all on public.departures from anon,authenticated;
grant select on public.departures to authenticated;
create policy departures_owner on public.departures for select to authenticated using (
  owner_id=(select auth.uid()) and exists(select 1 from public.profiles where id=(select auth.uid()) and role='operator'));

create function public.create_departure(p_tour uuid,p_boat uuid,p_starts timestamptz,p_capacity integer,p_charges jsonb,p_published boolean)
returns public.departures language plpgsql security definer set search_path='' as $$
declare trip public.tours; boat public.boats; result public.departures; finish timestamptz;
begin
  if (select role from public.profiles where id=auth.uid()) is distinct from 'operator' then
    raise exception 'Operator required' using errcode='42501'; end if;
  select * into trip from public.tours where id=p_tour and owner_id=auth.uid();
  if not found then raise exception 'Tour not found' using errcode='P0002'; end if;
  select * into boat from public.boats where id=p_boat and owner_id=auth.uid() for update;
  if not found then raise exception 'Boat not found' using errcode='P0002'; end if;
  if p_capacity is null or p_capacity<1 or p_capacity>boat.capacity or p_starts is null
    or not isfinite(p_starts) or p_starts<=now() or p_published is null then
    raise exception 'Invalid capacity or schedule' using errcode='22023'; end if;
  finish:=p_starts+make_interval(mins=>trip.duration_minutes);
  if p_published and (not exists(select 1 from public.destinations where slug=trip.destination_slug and published)
    or not exists(select 1 from public.boat_permits where boat_id=p_boat and status='approved'
      and expires_on>=greatest((now() at time zone 'America/Lima')::date,(finish at time zone 'America/Lima')::date))) then
    raise exception 'Published destination and valid approved permit required' using errcode='22023'; end if;
  insert into public.departures(owner_id,tour_id,boat_id,starts_at,ends_at,capacity,charges,published)
    values(auth.uid(),p_tour,p_boat,p_starts,finish,p_capacity,p_charges,p_published) returning * into result;
  return result;
end $$;
revoke all on function public.create_departure(uuid,uuid,timestamptz,integer,jsonb,boolean) from public,anon;
grant execute on function public.create_departure(uuid,uuid,timestamptz,integer,jsonb,boolean) to authenticated;

-- Boat updates already lock the boat row; creation takes that same lock first.
create function public.guard_boat_departures() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.capacity<old.capacity and exists(select 1 from public.departures where boat_id=old.id and ends_at>now() and capacity>new.capacity) then
    raise exception 'Capacity below scheduled departure' using errcode='22023'; end if;
  return new;
end $$;
revoke all on function public.guard_boat_departures() from public,anon,authenticated;
create trigger boat_departure_capacity before update of capacity on public.boats for each row execute function public.guard_boat_departures();

-- Public projection: no operator UUIDs, private boat details or document paths.
create function public.public_departures(p_lang text default 'es') returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if p_lang is null or p_lang not in ('es','en') then raise exception 'Invalid language' using errcode='22023'; end if;
  return coalesce((select jsonb_agg(listing.data order by listing.starts_at,listing.id) from (
    select d.id,d.starts_at,jsonb_build_object('id',d.id,'starts_at',d.starts_at,'ends_at',d.ends_at,'capacity',d.capacity,
      'tour',case when p_lang='es' then t.name_es else t.name_en end,'duration_minutes',t.duration_minutes,
      'destination',case when p_lang='es' then dest.name_es else dest.name_en end,'boat_kind',b.kind,
      'currency','PEN','price_per_passenger_cents',d.total_cents,'charges',d.charges,
      'external_costs_notice',case when p_lang='es' then 'Los cargos externos y opcionales no se cobran aquí. Confirma los posibles cargos de balsa y traslado periférico antes de viajar.'
      else 'External and optional charges are not collected here. Confirm possible raft and peripheral transfer charges before travelling.' end) as data
    from public.departures d join public.tours t on t.id=d.tour_id join public.boats b on b.id=d.boat_id
      join public.destinations dest on dest.slug=t.destination_slug join public.profiles p on p.id=d.owner_id
    where d.published and d.starts_at>now() and dest.published and p.role='operator'
      and exists(select 1 from public.boat_permits where boat_id=d.boat_id and status='approved'
        and expires_on>=greatest((now() at time zone 'America/Lima')::date,(d.ends_at at time zone 'America/Lima')::date))
    -- ponytail: first 100 upcoming departures; add cursor pagination when the catalog exceeds this limit.
    order by d.starts_at,d.id limit 100
  ) listing),'[]'::jsonb);
end $$;
revoke all on function public.public_departures(text) from public;
grant execute on function public.public_departures(text) to anon,authenticated;
commit;
