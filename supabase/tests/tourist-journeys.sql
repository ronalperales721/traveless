-- Development only. Isolated synthetic history; all fixtures roll back.
begin;
do $$ declare v_name text; begin
  foreach v_name in array array['a','b','operator','boat','tour','departure','confirmed','expired'] loop
    perform set_config('test.'||v_name,gen_random_uuid()::text,true);
  end loop;
end $$;
insert into auth.users(id,email) select u.id,u.id::text||'@example.invalid' from (values
  (current_setting('test.a')::uuid),(current_setting('test.b')::uuid),(current_setting('test.operator')::uuid)) u(id);
update public.profiles as p set role='operator' where p.id=current_setting('test.operator')::uuid;
insert into public.boats(id,owner_id,name,capacity,kind,life_jackets,oxygen,radio)
values(current_setting('test.boat')::uuid,current_setting('test.operator')::uuid,'T15 SQL',5,'normal',5,true,true);
insert into public.tours(id,owner_id,destination_slug,name_es,name_en,duration_minutes)
values(current_setting('test.tour')::uuid,current_setting('test.operator')::uuid,'demo-taquile','Viaje de prueba','Test journey',60);
insert into public.departures(id,owner_id,tour_id,boat_id,starts_at,ends_at,capacity,charges,published,completed_at)
values(current_setting('test.departure')::uuid,current_setting('test.operator')::uuid,current_setting('test.tour')::uuid,current_setting('test.boat')::uuid,
  now()-interval '3 hours',now()-interval '2 hours',5,'[{"kind":"included","label_es":"Viaje","label_en":"Trip","amount_cents":1000}]',false,now()-interval '1 hour');
insert into public.reservations(id,tourist_id,departure_id,operation_key,passengers,status,charges,unit_price_cents,total_cents,created_at,expires_at)
select r.id,current_setting('test.a')::uuid,current_setting('test.departure')::uuid,gen_random_uuid(),1,r.status,'[]',1000,1000,now()-interval '4 hours',now()-interval '3 hours 45 minutes'
from (values(current_setting('test.confirmed')::uuid,'confirmed'),(current_setting('test.expired')::uuid,'pending')) r(id,status);
insert into public.tickets(reservation_id) values(current_setting('test.confirmed')::uuid);
insert into public.boardings(reservation_id,operator_id) values(current_setting('test.confirmed')::uuid,current_setting('test.operator')::uuid);
insert into public.reviews(reservation_id,tourist_id,rating,comment)
values(current_setting('test.confirmed')::uuid,current_setting('test.a')::uuid,5,'<img src=x onerror=alert(1)>');
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.a'),'role','authenticated')::text,true);
set local role authenticated;
do $$ declare v_es jsonb; v_en jsonb; v_paid jsonb; v_expired jsonb; begin
  v_es:=public.tourist_journeys('es');v_en:=public.tourist_journeys('en');
  if jsonb_array_length(v_es)<>2 or v_es->0->>'tour'<>'Viaje de prueba' or v_en->0->>'tour'<>'Test journey' then
    raise exception 'FAIL own bilingual history'; end if;
  select e.value into v_paid from jsonb_array_elements(v_es) e where e.value->>'id'=current_setting('test.confirmed');
  select e.value into v_expired from jsonb_array_elements(v_es) e where e.value->>'id'=current_setting('test.expired');
  if v_paid->>'ticket_code' is null or v_paid->>'completed_at' is null or v_paid->>'boarded_at' is null
    or v_paid->'review'->>'comment'<>'<img src=x onerror=alert(1)>' then raise exception 'FAIL ticket eligibility and plain comment'; end if;
  if v_expired->>'status'<>'expired' or v_expired->>'ticket_code' is not null then raise exception 'FAIL effective expiry'; end if;
  if v_es::text like '%tourist_id%' or v_es::text like '%owner_id%' or v_es::text like '%email%' then raise exception 'FAIL excess data'; end if;
  begin perform public.tourist_journeys('fr');raise exception 'FAIL unsupported language';exception when invalid_parameter_value then null;end;
end $$;
reset role;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.b'),'role','authenticated')::text,true);
set local role authenticated;
do $$ begin
  if public.tourist_journeys('es')<>'[]'::jsonb then raise exception 'FAIL cross history'; end if;
end $$;
reset role;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.operator'),'role','authenticated')::text,true);
set local role authenticated;
do $$ begin
  begin perform public.tourist_journeys('es');raise exception 'FAIL operator history';exception when insufficient_privilege then null;end;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform public.tourist_journeys('es');raise exception 'FAIL anonymous history';exception when insufficient_privilege then null;end;
end $$;
reset role;
select 'PASS tourist journeys: own bilingual historic itinerary, confirmed QR only, expiry without cleanup, boarding/completion/review projection, cross-role isolation; fixtures rolled back' as result;
rollback;
