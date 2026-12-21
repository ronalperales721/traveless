begin;
create table public.payment_simulator_settings (
  id boolean primary key default true check(id),
  enabled boolean not null default false
);
insert into public.payment_simulator_settings(id) values(true);
alter table public.payment_simulator_settings enable row level security;
revoke all on public.payment_simulator_settings from public,anon,authenticated;

create table public.simulated_payments (
  reservation_id uuid primary key references public.reservations(id),
  decision text not null check(decision in ('approved','rejected')),
  amount_cents integer not null check(amount_cents>0),
  currency text not null default 'PEN' check(currency='PEN'),
  operator_id uuid not null references public.profiles(id),
  family_label text not null default 'demo-family' check(family_label='demo-family'),
  operator_cents integer not null check(operator_cents>=0),
  family_cents integer not null check(family_cents>=0),
  simulated boolean not null default true check(simulated),
  created_at timestamptz not null default clock_timestamp(),
  check((decision='approved' and family_cents=amount_cents/5 and operator_cents=amount_cents-family_cents)
    or (decision='rejected' and operator_cents=0 and family_cents=0))
);
create table public.simulated_payment_events (
  tourist_id uuid not null references public.profiles(id),
  event_id uuid not null,
  reservation_id uuid not null references public.reservations(id),
  decision text not null check(decision in ('approved','rejected')),
  created_at timestamptz not null default clock_timestamp(),
  primary key(tourist_id,event_id)
);
create table public.tickets (
  reservation_id uuid primary key references public.reservations(id),
  code uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default clock_timestamp()
);
alter table public.simulated_payments enable row level security;
alter table public.simulated_payment_events enable row level security;
alter table public.tickets enable row level security;
revoke all on public.simulated_payments,public.simulated_payment_events,public.tickets from public,anon,authenticated;
grant select on public.simulated_payments,public.simulated_payment_events,public.tickets to authenticated;
create policy payments_own on public.simulated_payments for select to authenticated
using(exists(select 1 from public.reservations r where r.id=reservation_id and r.tourist_id=(select auth.uid())));
create policy payment_events_own on public.simulated_payment_events for select to authenticated using(tourist_id=(select auth.uid()));
create policy tickets_own on public.tickets for select to authenticated
using(exists(select 1 from public.reservations r where r.id=reservation_id and r.tourist_id=(select auth.uid())));

create function public.simulate_payment(p_tourist uuid,p_reservation uuid,p_event uuid,p_decision text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare booking public.reservations; trip public.departures; previous public.simulated_payment_events;
  payment public.simulated_payments; instant timestamptz;
begin
  if current_setting('transaction_isolation')<>'read committed' then raise exception 'Read committed required' using errcode='22023'; end if;
  perform 1 from public.payment_simulator_settings where id and enabled for share;
  if not found then raise exception 'Simulator disabled' using errcode='42501'; end if;
  if p_tourist is null or p_reservation is null or p_event is null or p_decision is null or p_decision not in ('approved','rejected') then
    raise exception 'Invalid simulation' using errcode='22023'; end if;
  -- Same lock order as reserve_departure; also serializes event keys across reservations.
  perform 1 from public.profiles where id=p_tourist and role='tourist' for update;
  if not found then raise exception 'Tourist required' using errcode='42501'; end if;
  select * into previous from public.simulated_payment_events where tourist_id=p_tourist and event_id=p_event;
  if found and (previous.reservation_id<>p_reservation or previous.decision<>p_decision) then
    raise exception 'Event conflict' using errcode='PT409'; end if;
  select * into booking from public.reservations where id=p_reservation and tourist_id=p_tourist;
  if not found then raise exception 'Reservation not found' using errcode='P0002'; end if;
  select * into trip from public.departures where id=booking.departure_id for update;
  select * into booking from public.reservations where id=p_reservation for update;
  select * into payment from public.simulated_payments where reservation_id=booking.id;
  if found then
    if payment.decision<>p_decision then raise exception 'Payment already decided' using errcode='PT409'; end if;
  else
    if booking.status<>'pending' then raise exception 'Reservation not pending' using errcode='PT409'; end if;
    if p_decision='approved' then
      if not trip.published then raise exception 'Departure unavailable' using errcode='PT409'; end if;
      perform 1 from public.profiles where id=trip.owner_id and role='operator' for share;
      if not found then raise exception 'Operator unavailable' using errcode='PT409'; end if;
      perform 1 from public.boats where id=trip.boat_id and owner_id=trip.owner_id and capacity>=trip.capacity for share;
      if not found then raise exception 'Boat unavailable' using errcode='PT409'; end if;
      perform 1 from public.tours t join public.destinations d on d.slug=t.destination_slug
        where t.id=trip.tour_id and t.owner_id=trip.owner_id and d.published for share of t,d;
      if not found then raise exception 'Destination unavailable' using errcode='PT409'; end if;
      perform 1 from public.boat_permits where boat_id=trip.boat_id and owner_id=trip.owner_id and status='approved'
        and expires_on>=greatest((clock_timestamp() at time zone 'America/Lima')::date,(trip.ends_at at time zone 'America/Lima')::date)
        order by id limit 1 for share;
      if not found then raise exception 'Valid permit required' using errcode='PT409'; end if;
    end if;
    instant:=clock_timestamp();
    if booking.expires_at<=instant or trip.starts_at<=instant then raise exception 'Reservation expired or departure started' using errcode='PT409'; end if;
    insert into public.simulated_payments(reservation_id,decision,amount_cents,operator_id,operator_cents,family_cents)
      values(booking.id,p_decision,booking.total_cents,trip.owner_id,
        case when p_decision='approved' then booking.total_cents-booking.total_cents/5 else 0 end,
        case when p_decision='approved' then booking.total_cents/5 else 0 end);
    update public.reservations set status=case when p_decision='approved' then 'confirmed' else 'rejected' end where id=booking.id;
    if p_decision='approved' then insert into public.tickets(reservation_id) values(booking.id); end if;
  end if;
  insert into public.simulated_payment_events(tourist_id,event_id,reservation_id,decision)
    values(p_tourist,p_event,booking.id,p_decision) on conflict(tourist_id,event_id) do nothing;
  return jsonb_build_object('payment',(select to_jsonb(p) from public.simulated_payments p where reservation_id=booking.id),
    'ticket',(select to_jsonb(t) from public.tickets t where reservation_id=booking.id));
end $$;
revoke all on function public.simulate_payment(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.simulate_payment(uuid,uuid,uuid,text) to service_role;
commit;
