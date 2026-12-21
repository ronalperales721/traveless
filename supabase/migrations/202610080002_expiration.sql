begin;
-- One predicate for booking and advisory availability; the database supplies the time.
create function public.reservation_holds_seats(p_status text,p_expires timestamptz,p_at timestamptz)
returns boolean language sql immutable set search_path='' as $$
  select p_status='confirmed' or (p_status='pending' and p_expires>p_at);
$$;
revoke all on function public.reservation_holds_seats(text,timestamptz,timestamptz) from public;
grant execute on function public.reservation_holds_seats(text,timestamptz,timestamptz) to anon,authenticated;

create function public.departure_availability(p_departure uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('departure_id',d.id,'capacity',d.capacity,
    'available_seats',greatest(0,d.capacity-coalesce((select sum(r.passengers) from public.reservations r
      where r.departure_id=d.id and public.reservation_holds_seats(r.status,r.expires_at,statement_timestamp())),0)),
    'checked_at',statement_timestamp())
  from public.departures d join public.tours t on t.id=d.tour_id and t.owner_id=d.owner_id
    join public.destinations dest on dest.slug=t.destination_slug
    join public.boats b on b.id=d.boat_id and b.owner_id=d.owner_id
    join public.profiles p on p.id=d.owner_id
  where d.id=p_departure and d.published and d.starts_at>statement_timestamp()
    and dest.published and p.role='operator' and b.capacity>=d.capacity
    and exists(select 1 from public.boat_permits where boat_id=d.boat_id and owner_id=d.owner_id and status='approved'
      and expires_on>=greatest((statement_timestamp() at time zone 'America/Lima')::date,(d.ends_at at time zone 'America/Lima')::date));
$$;
revoke all on function public.departure_availability(uuid) from public;
grant execute on function public.departure_availability(uuid) to anon,authenticated;

create or replace function public.reserve_departure(p_departure uuid,p_passengers integer,p_key uuid)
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
    and public.reservation_holds_seats(status,expires_at,instant);
  if taken+p_passengers>trip.capacity then raise exception 'Not enough seats' using errcode='PT409'; end if;
  if trip.total_cents::bigint*p_passengers>2147483647 then raise exception 'Total too large' using errcode='22023'; end if;
  insert into public.reservations(tourist_id,departure_id,operation_key,passengers,charges,unit_price_cents,total_cents,created_at,expires_at)
    values(auth.uid(),trip.id,p_key,p_passengers,trip.charges,trip.total_cents,trip.total_cents*p_passengers,instant,instant+interval '15 minutes')
    returning * into result;
  return result;
end $$;
revoke all on function public.reserve_departure(uuid,integer,uuid) from public,anon;
grant execute on function public.reserve_departure(uuid,integer,uuid) to authenticated;

commit;
