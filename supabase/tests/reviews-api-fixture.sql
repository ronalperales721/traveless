-- Development only. COMMIT is intentional: fixtures feed tests/cloud/reviews.mjs.
-- Creates new isolated records; never edits existing trips or their timestamps.
begin;
do $$
declare v_operator uuid; v_tourist uuid; v_boat uuid:=gen_random_uuid(); v_tour uuid:=gen_random_uuid();
  v_departure uuid; v_booking uuid; v_ends timestamptz; v_name text;
begin
  select u.id into v_operator from auth.users u join public.profiles p on p.id=u.id
    where u.email='traveless-operator-a@example.invalid' and p.role='operator';
  select u.id into v_tourist from auth.users u join public.profiles p on p.id=u.id
    where u.email='traveless-tourist-a@example.invalid' and p.role='tourist';
  if v_operator is null or v_tourist is null then raise exception 'T04 demo accounts with original roles required'; end if;
  insert into public.boats(id,owner_id,name,capacity,kind,life_jackets,oxygen,radio)
    values(v_boat,v_operator,'T14 API fixture',5,'normal',5,true,true);
  insert into public.tours(id,owner_id,destination_slug,name_es,name_en,duration_minutes)
    values(v_tour,v_operator,'demo-taquile','T14 API fixture','T14 API fixture',60);
  foreach v_name in array array['past','future'] loop
    v_departure:=gen_random_uuid();
    v_ends:=case when v_name='past' then clock_timestamp()-interval '1 hour' else clock_timestamp()+interval '2 days' end;
    insert into public.departures(id,owner_id,tour_id,boat_id,starts_at,ends_at,capacity,charges,published)
      values(v_departure,v_operator,v_tour,v_boat,v_ends-interval '1 hour',v_ends,5,
        '[{"kind":"included","label_es":"T14 API fixture","label_en":"T14 API fixture","amount_cents":1000}]',false);
    if v_name='past' then
      v_booking:=gen_random_uuid();
      insert into public.reservations(id,tourist_id,departure_id,operation_key,passengers,status,charges,unit_price_cents,total_cents,created_at,expires_at)
        values(v_booking,v_tourist,v_departure,gen_random_uuid(),1,'confirmed','[]',1000,1000,now(),now()+interval '15 minutes');
      insert into public.tickets(reservation_id) values(v_booking);
      -- Synthetic paid booking; real simulator was verified separately in T11.
      raise notice 'T14 fixture departure %, reservation %',v_departure,v_booking;
    end if;
  end loop;
end $$;
commit;
select 'READY T14 API fixtures: new private past/future departures and synthetic confirmed ticket retained' as result;
