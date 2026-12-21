begin;
create table public.reservations (
  id uuid primary key default gen_random_uuid(),
  tourist_id uuid not null references public.profiles(id),
  departure_id uuid not null references public.departures(id),
  operation_key uuid not null,
  passengers integer not null check(passengers>0),
  status text not null default 'pending' check(status in ('pending','confirmed','rejected','expired')),
  currency text not null default 'PEN' check(currency='PEN'),
  charges jsonb not null,
  unit_price_cents integer not null check(unit_price_cents>0),
  total_cents integer not null check(total_cents::bigint=unit_price_cents::bigint*passengers),
  created_at timestamptz not null,
  expires_at timestamptz not null check(expires_at=created_at+interval '15 minutes'),
  unique(tourist_id,operation_key)
);
create index reservations_departure_idx on public.reservations(departure_id);
alter table public.reservations enable row level security;
revoke all on public.reservations from public,anon,authenticated;
grant select on public.reservations to authenticated;
create policy reservations_own on public.reservations for select to authenticated
using(tourist_id=(select auth.uid()));

create function public.reserve_departure(p_departure uuid,p_passengers integer,p_key uuid)
returns public.reservations language plpgsql security definer set search_path='' as $$
declare trip public.departures; result public.reservations; taken bigint; instant timestamptz;
begin
  if current_setting('transaction_isolation')<>'read committed' then
    raise exception 'Read committed required' using errcode='22023'; end if;
  if p_departure is null or p_key is null or p_passengers is null or p_passengers<1 then
    raise exception 'Invalid reservation' using errcode='22023'; end if;
  -- Serializes operation keys across different departures for this tourist only.
  perform 1 from public.profiles where id=auth.uid() and role='tourist' for update;
  if not found then raise exception 'Tourist required' using errcode='42501'; end if;
  select * into result from public.reservations where tourist_id=auth.uid() and operation_key=p_key;
  if found then
    if result.departure_id<>p_departure or result.passengers<>p_passengers then
      raise exception 'Operation key conflict' using errcode='PT409'; end if;
    return result;
  end if;
  select * into trip from public.departures where id=p_departure and published for update;
  if not found then raise exception 'Departure not found' using errcode='P0002'; end if;
  perform 1 from public.profiles where id=trip.owner_id and role='operator' for share;
  if not found then raise exception 'Departure unavailable' using errcode='PT409'; end if;
  perform 1 from public.boats where id=trip.boat_id and owner_id=trip.owner_id and capacity>=trip.capacity for share;
  if not found then raise exception 'Boat unavailable' using errcode='PT409'; end if;
  perform 1 from public.tours t join public.destinations d on d.slug=t.destination_slug
    where t.id=trip.tour_id and t.owner_id=trip.owner_id and d.published for share of t,d;
  if not found then raise exception 'Destination unavailable' using errcode='PT409'; end if;
  perform 1 from public.boat_permits where boat_id=trip.boat_id and owner_id=trip.owner_id and status='approved'
    and expires_on>=greatest((clock_timestamp() at time zone 'America/Lima')::date,(trip.ends_at at time zone 'America/Lima')::date)
    order by id limit 1 for share;
  if not found then raise exception 'Valid approved permit required' using errcode='PT409'; end if;
  instant:=clock_timestamp();
  if trip.starts_at<=instant then raise exception 'Departure started' using errcode='PT409'; end if;
  select coalesce(sum(passengers),0) into taken from public.reservations where departure_id=trip.id
    and (status='confirmed' or (status='pending' and expires_at>instant));
  if taken+p_passengers>trip.capacity then raise exception 'Not enough seats' using errcode='PT409'; end if;
  if trip.total_cents::bigint*p_passengers>2147483647 then raise exception 'Total too large' using errcode='22023'; end if;
  insert into public.reservations(tourist_id,departure_id,operation_key,passengers,charges,unit_price_cents,total_cents,created_at,expires_at)
    values(auth.uid(),trip.id,p_key,p_passengers,trip.charges,trip.total_cents,trip.total_cents*p_passengers,instant,instant+interval '15 minutes')
    returning * into result;
  return result;
end $$;
revoke all on function public.reserve_departure(uuid,integer,uuid) from public,anon;
grant execute on function public.reserve_departure(uuid,integer,uuid) to authenticated;

create function public.guard_reserved_departure() returns trigger language plpgsql security definer set search_path='' as $$
begin
  -- Preserve the historical trip as well as active bookings; no rescheduling flow exists yet.
  if row(new.owner_id,new.tour_id,new.boat_id,new.starts_at,new.ends_at,new.capacity,new.charges)
    is distinct from row(old.owner_id,old.tour_id,old.boat_id,old.starts_at,old.ends_at,old.capacity,old.charges)
    and exists(select 1 from public.reservations where departure_id=old.id) then
    raise exception 'Reserved departure is immutable' using errcode='PT409'; end if;
  return new;
end $$;
revoke all on function public.guard_reserved_departure() from public,anon,authenticated;
create trigger reserved_departure_immutable before update on public.departures
for each row execute function public.guard_reserved_departure();
commit;
