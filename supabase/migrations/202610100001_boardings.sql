begin;
create table public.boardings (
  reservation_id uuid primary key references public.tickets(reservation_id),
  operator_id uuid not null references public.profiles(id),
  boarded_at timestamptz not null default clock_timestamp()
);
create table public.boarding_events (
  departure_id uuid not null references public.departures(id),
  event_id uuid not null,
  ticket_code uuid not null references public.tickets(code),
  primary key(departure_id,event_id)
);
alter table public.boardings enable row level security;
alter table public.boarding_events enable row level security;
revoke all on public.boardings,public.boarding_events from public,anon,authenticated;
-- Only the minimal RPC projection is exposed; no table grants or permissive policies.

create function public.boarding_manifest(p_departure uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_trip public.departures; v_entries jsonb;
begin
  if current_setting('transaction_isolation')<>'read committed' then raise exception 'Read committed required' using errcode='22023'; end if;
  select d.* into v_trip from public.departures d where d.id=p_departure and d.owner_id=auth.uid() for share;
  if not found then raise exception 'Departure not found' using errcode='P0002'; end if;
  perform 1 from public.profiles p where p.id=auth.uid() and p.role='operator' for share;
  if not found then raise exception 'Operator required' using errcode='42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('ticket_code',t.code,'passengers',r.passengers,
    'label','Grupo de prueba','boarded_at',b.boarded_at) order by t.code),'[]'::jsonb)
  into v_entries from public.tickets t join public.reservations r on r.id=t.reservation_id
    left join public.boardings b on b.reservation_id=r.id
    where r.departure_id=v_trip.id and r.status='confirmed';
  return jsonb_build_object('departure_id',v_trip.id,'schema_version',1,'downloaded_at',clock_timestamp(),
    'starts_at',v_trip.starts_at,'ends_at',v_trip.ends_at,'tickets',v_entries);
end $$;

create or replace function public.sync_boardings(p_departure uuid,p_events jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_item jsonb; v_event uuid; v_code uuid; v_previous uuid; v_booking uuid;
  v_boarded public.boardings; v_results jsonb:='[]'::jsonb;
begin
  if current_setting('transaction_isolation')<>'read committed' then raise exception 'Read committed required' using errcode='22023'; end if;
  if p_events is null or jsonb_typeof(p_events)<>'array' then raise exception 'Invalid events' using errcode='22023'; end if;
  if jsonb_array_length(p_events) not between 1 and 100 then raise exception 'Invalid event count' using errcode='22023'; end if;
  perform 1 from public.departures d where d.id=p_departure and d.owner_id=auth.uid() for update;
  if not found then raise exception 'Departure not found' using errcode='P0002'; end if;
  perform 1 from public.profiles p where p.id=auth.uid() and p.role='operator' for share;
  if not found then raise exception 'Operator required' using errcode='42501'; end if;
  for v_item in select e.value from jsonb_array_elements(p_events) e loop
    if jsonb_typeof(v_item)<>'object' or v_item-array['event_id','ticket_code']<>'{}'::jsonb
      or coalesce(jsonb_typeof(v_item->'event_id'),'')<>'string'
      or coalesce(jsonb_typeof(v_item->'ticket_code'),'')<>'string' then
      raise exception 'Invalid event' using errcode='22023'; end if;
    v_event:=(v_item->>'event_id')::uuid; v_code:=(v_item->>'ticket_code')::uuid;
    select r.id into v_booking from public.reservations r join public.tickets t on t.reservation_id=r.id
      where t.code=v_code and r.departure_id=p_departure and r.status='confirmed' for share of r,t;
    if not found then raise exception 'Confirmed ticket not found' using errcode='P0002'; end if;
    select be.ticket_code into v_previous from public.boarding_events be
      where be.departure_id=p_departure and be.event_id=v_event;
    if found and v_previous<>v_code then raise exception 'Event conflict' using errcode='PT409'; end if;
    insert into public.boardings as b(reservation_id,operator_id) values(v_booking,auth.uid()) on conflict(reservation_id) do nothing;
    insert into public.boarding_events as be(departure_id,event_id,ticket_code) values(p_departure,v_event,v_code)
      on conflict(departure_id,event_id) do nothing;
    select b.* into v_boarded from public.boardings b where b.reservation_id=v_booking;
    v_results:=v_results||jsonb_build_array(jsonb_build_object('event_id',v_event,'ticket_code',v_code,'boarded_at',v_boarded.boarded_at));
  end loop;
  return v_results;
end $$;
revoke all on function public.boarding_manifest(uuid),public.sync_boardings(uuid,jsonb) from public,anon;
grant execute on function public.boarding_manifest(uuid),public.sync_boardings(uuid,jsonb) to authenticated;
commit;
