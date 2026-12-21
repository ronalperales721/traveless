-- Development only; all synthetic users, approvals and reservations roll back.
begin;
do $$ declare name text; begin
  foreach name in array array['tourist_a','tourist_b','operator','boat','tour','departure','permit','key'] loop
    perform set_config('test.'||name,gen_random_uuid()::text,true);
  end loop;
end $$;
insert into auth.users(id,email) select id,id::text||'@example.invalid' from
  (values(current_setting('test.tourist_a')::uuid),(current_setting('test.tourist_b')::uuid),(current_setting('test.operator')::uuid)) u(id);
update public.profiles set role='operator' where id=current_setting('test.operator')::uuid;
insert into public.boats(id,owner_id,name,capacity,kind,life_jackets,oxygen,radio)
values(current_setting('test.boat')::uuid,current_setting('test.operator')::uuid,'T10 SQL',3,'normal',3,true,true);
insert into public.tours(id,owner_id,destination_slug,name_es,name_en,duration_minutes)
values(current_setting('test.tour')::uuid,current_setting('test.operator')::uuid,'demo-taquile','Prueba SQL','SQL test',120);
insert into public.departures(id,owner_id,tour_id,boat_id,starts_at,ends_at,capacity,charges,published)
values(current_setting('test.departure')::uuid,current_setting('test.operator')::uuid,current_setting('test.tour')::uuid,current_setting('test.boat')::uuid,
now()+interval '2 days',now()+interval '2 days 2 hours',3,
'[{"kind":"included","label_es":"Viaje","label_en":"Trip","amount_cents":1500},{"kind":"external","label_es":"Balsa","label_en":"Raft","amount_cents":900}]',true);

insert into public.boat_permits(id,boat_id,owner_id,expires_on,mime_type,byte_size,status,reviewed_by,reviewed_at)
values(current_setting('test.permit')::uuid,current_setting('test.boat')::uuid,current_setting('test.operator')::uuid,current_date+20,'application/pdf',50,'approved',current_setting('test.operator')::uuid,now());

-- Fixed instants test the exact boundary without sleeps or a test-only production clock.
do $$ declare deadline timestamptz:='2030-01-01 12:15:00+00'; begin
  if not public.reservation_holds_seats('pending',deadline,deadline-interval '1 microsecond')
    or public.reservation_holds_seats('pending',deadline,deadline)
    or public.reservation_holds_seats('pending',deadline,deadline+interval '1 microsecond')
    or not public.reservation_holds_seats('confirmed',deadline,deadline+interval '1 day')
    or public.reservation_holds_seats('rejected',deadline,deadline-interval '1 day')
    or public.reservation_holds_seats('expired',deadline,deadline-interval '1 day') then
    raise exception 'FAIL expiration boundary'; end if;
end $$;

select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.tourist_a'),'role','authenticated')::text,true);
set local role authenticated;
select set_config('test.reservation',(public.reserve_departure(current_setting('test.departure')::uuid,3,current_setting('test.key')::uuid)).id::text,true);
reset role;
set local role anon;
do $$ declare result jsonb; begin
  result:=public.departure_availability(current_setting('test.departure')::uuid);
  if result is null or (result->>'available_seats')::integer<>0 or result ? 'tourist_id' or result ? 'reservations' then
    raise exception 'FAIL active availability'; end if;
end $$;
reset role;
-- Age only this transaction's fixture; keep the persisted status pending.
update public.reservations set created_at=statement_timestamp()-interval '16 minutes',expires_at=statement_timestamp()-interval '1 minute'
where id=current_setting('test.reservation')::uuid;
select set_config('test.old_expiry',expires_at::text,true) from public.reservations where id=current_setting('test.reservation')::uuid;
set local role anon;
do $$ begin
  if (public.departure_availability(current_setting('test.departure')::uuid)->>'available_seats')::integer<>3 then
    raise exception 'FAIL release without cleanup'; end if;
end $$;
reset role;
set local role authenticated;
do $$ declare original public.reservations; begin
  original:=public.reserve_departure(current_setting('test.departure')::uuid,3,current_setting('test.key')::uuid);
  if original.id<>current_setting('test.reservation')::uuid or original.expires_at<>current_setting('test.old_expiry')::timestamptz
    or original.status<>'pending' or original.total_cents<>4500 then raise exception 'FAIL expired retry changed original'; end if;
end $$;
reset role;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.tourist_b'),'role','authenticated')::text,true);
set local role authenticated;
select set_config('test.replacement',(public.reserve_departure(current_setting('test.departure')::uuid,3,gen_random_uuid())).id::text,true);
do $$ begin
  begin perform public.reserve_departure(current_setting('test.departure')::uuid,1,gen_random_uuid());
    raise exception 'FAIL replacement oversale'; exception when sqlstate 'PT409' then null; end;
end $$;
reset role;
-- Confirmed stays occupied beyond expiry; rejected and expired never occupy seats.
update public.reservations set status='confirmed',created_at=statement_timestamp()-interval '16 minutes',expires_at=statement_timestamp()-interval '1 minute'
where id=current_setting('test.replacement')::uuid;
set local role anon;
do $$ begin
  if (public.departure_availability(current_setting('test.departure')::uuid)->>'available_seats')::integer<>0 then raise exception 'FAIL confirmed release'; end if;
end $$;
reset role;
update public.reservations set status='rejected' where id=current_setting('test.replacement')::uuid;
set local role anon;
do $$ begin
  if (public.departure_availability(current_setting('test.departure')::uuid)->>'available_seats')::integer<>3 then raise exception 'FAIL rejected occupies'; end if;
end $$;
reset role;
update public.departures set published=false where id=current_setting('test.departure')::uuid;
set local role anon;
do $$ begin
  if public.departure_availability(current_setting('test.departure')::uuid) is not null then raise exception 'FAIL private departure'; end if;
end $$;
reset role;
update public.departures set published=true where id=current_setting('test.departure')::uuid;
update public.boat_permits set status='rejected' where id=current_setting('test.permit')::uuid;
set local role anon;
do $$ begin
  if public.departure_availability(current_setting('test.departure')::uuid) is not null then raise exception 'FAIL invalid permit availability'; end if;
end $$;
reset role;
rollback;
select 'PASS expiration: before/at/after deadline, release without cleanup, original retry unchanged, another tourist rebooks, confirmed seats retained, private/ineligible departures hidden; fixtures rolled back' as result;

