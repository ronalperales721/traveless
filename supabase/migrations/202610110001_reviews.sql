begin;
alter table public.departures add column completed_at timestamptz
  check(completed_at is null or (isfinite(completed_at) and completed_at>=ends_at));

create table public.reviews (
  reservation_id uuid primary key references public.reservations(id),
  tourist_id uuid not null references public.profiles(id),
  rating integer not null check(rating between 1 and 5),
  comment text not null check(char_length(comment)<=2000),
  created_at timestamptz not null default clock_timestamp()
);
create index reviews_tourist_idx on public.reviews(tourist_id,created_at desc);
alter table public.reviews enable row level security;
revoke all on public.reviews from public,anon,authenticated;
grant select on public.reviews to authenticated;
create policy reviews_own on public.reviews for select to authenticated
  using(tourist_id=(select auth.uid()));

create function public.complete_departure(p_departure uuid)
returns public.departures language plpgsql security definer set search_path='' as $$
declare v_trip public.departures;
begin
  if current_setting('transaction_isolation')<>'read committed' then
    raise exception 'Read committed required' using errcode='22023'; end if;
  if p_departure is null then raise exception 'Departure required' using errcode='22023'; end if;
  select d.* into v_trip from public.departures d where d.id=p_departure and d.owner_id=auth.uid() for update;
  if not found then raise exception 'Departure not found' using errcode='P0002'; end if;
  perform 1 from public.profiles p where p.id=auth.uid() and p.role='operator' for share;
  if not found then raise exception 'Operator required' using errcode='42501'; end if;
  if v_trip.ends_at>clock_timestamp() then raise exception 'Departure has not ended' using errcode='PT409'; end if;
  -- Replays preserve the first server timestamp; completion never rewrites the journey.
  if v_trip.completed_at is null then
    update public.departures as d set completed_at=clock_timestamp() where d.id=v_trip.id returning d.* into v_trip;
  end if;
  return v_trip;
end $$;

create function public.create_review(p_reservation uuid,p_rating integer,p_comment text)
returns public.reviews language plpgsql security definer set search_path='' as $$
declare v_booking public.reservations; v_trip public.departures; v_review public.reviews;
begin
  if current_setting('transaction_isolation')<>'read committed' then
    raise exception 'Read committed required' using errcode='22023'; end if;
  if p_reservation is null or p_rating is null or p_rating not between 1 and 5
    or p_comment is null or char_length(p_comment)>2000 then
    raise exception 'Invalid review' using errcode='22023'; end if;
  -- Match reservation lock order: tourist, departure, reservation.
  perform 1 from public.profiles p where p.id=auth.uid() and p.role='tourist' for share;
  if not found then raise exception 'Tourist required' using errcode='42501'; end if;
  select r.* into v_booking from public.reservations r where r.id=p_reservation and r.tourist_id=auth.uid();
  if not found then raise exception 'Reservation not found' using errcode='P0002'; end if;
  select d.* into v_trip from public.departures d where d.id=v_booking.departure_id for share;
  select r.* into v_booking from public.reservations r where r.id=p_reservation and r.tourist_id=auth.uid() for share;
  if v_booking.status<>'confirmed' or v_trip.completed_at is null then
    raise exception 'Confirmed booking and completed departure required' using errcode='PT409'; end if;
  perform 1 from public.boardings b where b.reservation_id=v_booking.id for share;
  if not found then raise exception 'Boarding required' using errcode='PT409'; end if;
  insert into public.reviews as r(reservation_id,tourist_id,rating,comment)
    values(v_booking.id,auth.uid(),p_rating,p_comment)
    on conflict(reservation_id) do nothing returning r.* into v_review;
  if not found then raise exception 'Review already exists' using errcode='PT409'; end if;
  return v_review;
end $$;
revoke all on function public.complete_departure(uuid),public.create_review(uuid,integer,text) from public,anon;
grant execute on function public.complete_departure(uuid),public.create_review(uuid,integer,text) to authenticated;
commit;
