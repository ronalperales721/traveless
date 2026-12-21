begin;
create table public.stripe_test_attempts (
  id uuid primary key,
  reservation_id uuid not null unique references public.reservations(id),
  tourist_id uuid not null references public.profiles(id),
  amount_cents integer not null check(amount_cents>0),
  currency text not null default 'PEN' check(currency='PEN'),
  status text not null default 'pending' check(status in ('pending','confirmed','refund_required','refunded')),
  session_id text unique,
  payment_id text unique,
  refund_id text unique,
  created_at timestamptz not null default clock_timestamp()
);
create table public.stripe_test_events (
  event_id text primary key,
  attempt_id uuid not null references public.stripe_test_attempts(id),
  created_at timestamptz not null default clock_timestamp()
);
alter table public.stripe_test_attempts enable row level security;
alter table public.stripe_test_events enable row level security;
revoke all on public.stripe_test_attempts,public.stripe_test_events from public,anon,authenticated;
grant select on public.stripe_test_attempts to authenticated;
create policy stripe_test_attempts_own on public.stripe_test_attempts for select to authenticated
using(tourist_id=(select auth.uid()));

create function public.stripe_test_prepare(p_tourist uuid,p_reservation uuid,p_key uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_booking public.reservations; v_trip public.departures; v_attempt public.stripe_test_attempts;
begin
  if current_setting('transaction_isolation')<>'read committed' or p_tourist is null or p_reservation is null or p_key is null then
    raise exception 'Invalid preparation' using errcode='22023'; end if;
  perform 1 from public.profiles p where p.id=p_tourist and p.role='tourist' for update;
  if not found then raise exception 'Tourist required' using errcode='42501'; end if;
  select r.* into v_booking from public.reservations r where r.id=p_reservation and r.tourist_id=p_tourist;
  if not found then raise exception 'Reservation not found' using errcode='P0002'; end if;
  select d.* into v_trip from public.departures d where d.id=v_booking.departure_id for update;
  select r.* into v_booking from public.reservations r where r.id=p_reservation for update;
  if v_booking.status<>'pending' or v_booking.expires_at<=clock_timestamp() or v_trip.starts_at<=clock_timestamp() or not v_trip.published then
    raise exception 'Reservation unavailable' using errcode='PT409'; end if;
  perform 1 from public.profiles p where p.id=v_trip.owner_id and p.role='operator' for share;
  if not found then raise exception 'Operator unavailable' using errcode='PT409'; end if;
  perform 1 from public.boats b where b.id=v_trip.boat_id and b.owner_id=v_trip.owner_id and b.capacity>=v_trip.capacity for share;
  if not found then raise exception 'Boat unavailable' using errcode='PT409'; end if;
  perform 1 from public.tours t join public.destinations d on d.slug=t.destination_slug
    where t.id=v_trip.tour_id and t.owner_id=v_trip.owner_id and d.published for share of t,d;
  if not found then raise exception 'Destination unavailable' using errcode='PT409'; end if;
  perform 1 from public.boat_permits bp where bp.boat_id=v_trip.boat_id and bp.owner_id=v_trip.owner_id and bp.status='approved'
    and bp.expires_on>=greatest((clock_timestamp() at time zone 'America/Lima')::date,(v_trip.ends_at at time zone 'America/Lima')::date)
    order by bp.id limit 1 for share;
  if not found then raise exception 'Valid permit required' using errcode='PT409'; end if;
  if v_booking.expires_at<=clock_timestamp() or v_trip.starts_at<=clock_timestamp() then
    raise exception 'Reservation expired' using errcode='PT409'; end if;
  select a.* into v_attempt from public.stripe_test_attempts a where a.reservation_id=p_reservation;
  if found then return to_jsonb(v_attempt); end if;
  if exists(select 1 from public.stripe_test_attempts a where a.id=p_key) then raise exception 'Operation conflict' using errcode='PT409'; end if;
  insert into public.stripe_test_attempts as a(id,reservation_id,tourist_id,amount_cents)
    values(p_key,p_reservation,p_tourist,v_booking.total_cents) returning a.* into v_attempt;
  return to_jsonb(v_attempt);
end $$;

-- Only the server may submit a verified, retrieved Stripe TEST paid session.
create function public.stripe_test_complete(p_event text,p_attempt uuid,p_session text,p_payment text,p_amount integer,p_currency text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_attempt public.stripe_test_attempts; v_booking public.reservations; v_trip public.departures;
  v_previous uuid; v_eligible boolean:=true;
begin
  if current_setting('transaction_isolation')<>'read committed' or p_attempt is null
    or p_event is null or p_event !~ '^evt_[A-Za-z0-9_]{1,240}$'
    or p_session is null or p_session !~ '^cs_test_[A-Za-z0-9_]{1,240}$'
    or p_payment is null or p_payment !~ '^pi_[A-Za-z0-9_]{1,240}$'
    or p_amount is null or p_currency is distinct from 'PEN' then
    raise exception 'Invalid test payment' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_event,0));
  select a.* into v_attempt from public.stripe_test_attempts a where a.id=p_attempt;
  if not found then raise exception 'Attempt not found' using errcode='P0002'; end if;
  -- Match the reservation/simulator lock order before changing its status.
  perform 1 from public.profiles p where p.id=v_attempt.tourist_id for update;
  select r.* into v_booking from public.reservations r where r.id=v_attempt.reservation_id;
  select d.* into v_trip from public.departures d where d.id=v_booking.departure_id for update;
  select r.* into v_booking from public.reservations r where r.id=v_attempt.reservation_id for update;
  select a.* into v_attempt from public.stripe_test_attempts a where a.id=p_attempt for update;
  if p_amount<>v_attempt.amount_cents or p_currency<>v_attempt.currency then raise exception 'Payment amount mismatch' using errcode='22023'; end if;
  select e.attempt_id into v_previous from public.stripe_test_events e where e.event_id=p_event;
  if found and v_previous<>p_attempt then raise exception 'Event conflict' using errcode='PT409'; end if;
  if v_attempt.status<>'pending' then
    if v_attempt.session_id<>p_session or v_attempt.payment_id<>p_payment then raise exception 'Payment conflict' using errcode='PT409'; end if;
  else
    if exists(select 1 from public.stripe_test_attempts a where a.id<>p_attempt and (a.session_id=p_session or a.payment_id=p_payment)) then
      raise exception 'Payment already used' using errcode='PT409'; end if;
    v_eligible:=v_booking.status='pending' and v_trip.published
      and not exists(select 1 from public.simulated_payments s where s.reservation_id=v_booking.id)
      and exists(select 1 from public.profiles p where p.id=v_attempt.tourist_id and p.role='tourist');
    perform 1 from public.profiles p where p.id=v_trip.owner_id and p.role='operator' for share;
    v_eligible:=v_eligible and found;
    perform 1 from public.boats b where b.id=v_trip.boat_id and b.owner_id=v_trip.owner_id and b.capacity>=v_trip.capacity for share;
    v_eligible:=v_eligible and found;
    perform 1 from public.tours t join public.destinations d on d.slug=t.destination_slug
      where t.id=v_trip.tour_id and t.owner_id=v_trip.owner_id and d.published for share of t,d;
    v_eligible:=v_eligible and found;
    perform 1 from public.boat_permits bp where bp.boat_id=v_trip.boat_id and bp.owner_id=v_trip.owner_id and bp.status='approved'
      and bp.expires_on>=greatest((clock_timestamp() at time zone 'America/Lima')::date,(v_trip.ends_at at time zone 'America/Lima')::date)
      order by bp.id limit 1 for share;
    v_eligible:=v_eligible and found;
    v_eligible:=v_eligible and v_booking.expires_at>clock_timestamp() and v_trip.starts_at>clock_timestamp();
    update public.stripe_test_attempts a set session_id=p_session,payment_id=p_payment,
      status=case when v_eligible then 'confirmed' else 'refund_required' end where a.id=p_attempt returning a.* into v_attempt;
    if v_eligible then
      update public.reservations r set status='confirmed' where r.id=v_booking.id;
      insert into public.tickets as t(reservation_id) values(v_booking.id);
    end if;
  end if;
  insert into public.stripe_test_events as e(event_id,attempt_id) values(p_event,p_attempt) on conflict(event_id) do nothing;
  return to_jsonb(v_attempt);
end $$;

create function public.stripe_test_refunded(p_attempt uuid,p_payment text,p_refund text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_attempt public.stripe_test_attempts;
begin
  if p_attempt is null or p_payment is null or p_refund is null or p_refund !~ '^re_[A-Za-z0-9_]{1,240}$' then
    raise exception 'Invalid refund' using errcode='22023'; end if;
  select a.* into v_attempt from public.stripe_test_attempts a where a.id=p_attempt for update;
  if not found then raise exception 'Attempt not found' using errcode='P0002'; end if;
  if v_attempt.payment_id is distinct from p_payment or v_attempt.status not in ('refund_required','refunded')
    or (v_attempt.refund_id is not null and v_attempt.refund_id<>p_refund) then raise exception 'Refund conflict' using errcode='PT409'; end if;
  update public.stripe_test_attempts a set status='refunded',refund_id=p_refund where a.id=p_attempt returning a.* into v_attempt;
  return to_jsonb(v_attempt);
end $$;
revoke all on function public.stripe_test_prepare(uuid,uuid,uuid),public.stripe_test_complete(text,uuid,text,text,integer,text),public.stripe_test_refunded(uuid,text,text) from public,anon,authenticated;
grant execute on function public.stripe_test_prepare(uuid,uuid,uuid),public.stripe_test_complete(text,uuid,text,text,integer,text),public.stripe_test_refunded(uuid,text,text) to service_role;
commit;
