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
values(current_setting('test.boat')::uuid,current_setting('test.operator')::uuid,'T11 SQL',10,'normal',10,true,true);
insert into public.tours(id,owner_id,destination_slug,name_es,name_en,duration_minutes)
values(current_setting('test.tour')::uuid,current_setting('test.operator')::uuid,'demo-taquile','Prueba SQL','SQL test',120);
insert into public.departures(id,owner_id,tour_id,boat_id,starts_at,ends_at,capacity,charges,published)
values(current_setting('test.departure')::uuid,current_setting('test.operator')::uuid,current_setting('test.tour')::uuid,current_setting('test.boat')::uuid,
now()+interval '2 days',now()+interval '2 days 2 hours',10,
'[{"kind":"included","label_es":"Viaje","label_en":"Trip","amount_cents":1501},{"kind":"external","label_es":"Balsa","label_en":"Raft","amount_cents":900}]',true);

insert into public.boat_permits(id,boat_id,owner_id,expires_on,mime_type,byte_size,status,reviewed_by,reviewed_at)
values(current_setting('test.permit')::uuid,current_setting('test.boat')::uuid,current_setting('test.operator')::uuid,current_date+20,'application/pdf',50,'approved',current_setting('test.operator')::uuid,now());
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.tourist_a'),'role','authenticated')::text,true);
set local role authenticated;
select set_config('test.paid',(public.reserve_departure(current_setting('test.departure')::uuid,1,gen_random_uuid())).id::text,true);
select set_config('test.reject',(public.reserve_departure(current_setting('test.departure')::uuid,1,gen_random_uuid())).id::text,true);
select set_config('test.late',(public.reserve_departure(current_setting('test.departure')::uuid,1,gen_random_uuid())).id::text,true);
do $$ begin
  begin perform public.simulate_payment(current_setting('test.tourist_a')::uuid,current_setting('test.paid')::uuid,gen_random_uuid(),'approved');
    raise exception 'FAIL client bypass'; exception when insufficient_privilege then null; end;
  begin update public.payment_simulator_settings set enabled=true;
    raise exception 'FAIL client enables simulator'; exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.payment_simulator_settings set enabled=false;
set local role service_role;
do $$ begin
  begin perform public.simulate_payment(current_setting('test.tourist_a')::uuid,current_setting('test.paid')::uuid,gen_random_uuid(),'approved');
    raise exception 'FAIL disabled simulator'; exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.payment_simulator_settings set enabled=true;
update public.boat_permits set status='rejected' where id=current_setting('test.permit')::uuid;
set local role service_role;
do $$ begin
  begin perform public.simulate_payment(current_setting('test.tourist_a')::uuid,current_setting('test.late')::uuid,gen_random_uuid(),'approved');
    raise exception 'FAIL invalid permit approval'; exception when sqlstate 'PT409' then null; end;
end $$;
reset role;
update public.boat_permits set status='approved' where id=current_setting('test.permit')::uuid;
select set_config('test.event',gen_random_uuid()::text,true);
set local role service_role;
do $$ declare first jsonb; again jsonb; begin
  begin perform public.simulate_payment(current_setting('test.tourist_b')::uuid,current_setting('test.paid')::uuid,gen_random_uuid(),'approved');
    raise exception 'FAIL foreign reservation'; exception when no_data_found then null; end;
  first:=public.simulate_payment(current_setting('test.tourist_a')::uuid,current_setting('test.paid')::uuid,current_setting('test.event')::uuid,'approved');
  again:=public.simulate_payment(current_setting('test.tourist_a')::uuid,current_setting('test.paid')::uuid,current_setting('test.event')::uuid,'approved');
  if first is distinct from again or first->'ticket'->>'code' is null
    or (first->'payment'->>'family_cents')::integer<>300 or (first->'payment'->>'operator_cents')::integer<>1201 then raise exception 'FAIL ticket/split/repeat'; end if;
  again:=public.simulate_payment(current_setting('test.tourist_a')::uuid,current_setting('test.paid')::uuid,gen_random_uuid(),'approved');
  if first is distinct from again then raise exception 'FAIL new event duplicates payment'; end if;
  begin perform public.simulate_payment(current_setting('test.tourist_a')::uuid,current_setting('test.paid')::uuid,current_setting('test.event')::uuid,'rejected');
    raise exception 'FAIL altered event'; exception when sqlstate 'PT409' then null; end;
  begin perform public.simulate_payment(current_setting('test.tourist_a')::uuid,current_setting('test.reject')::uuid,current_setting('test.event')::uuid,'approved');
    raise exception 'FAIL event reused on another booking'; exception when sqlstate 'PT409' then null; end;
  begin perform public.simulate_payment(current_setting('test.tourist_a')::uuid,current_setting('test.paid')::uuid,gen_random_uuid(),'rejected');
    raise exception 'FAIL reject confirmed'; exception when sqlstate 'PT409' then null; end;
  again:=public.simulate_payment(current_setting('test.tourist_a')::uuid,current_setting('test.reject')::uuid,gen_random_uuid(),'rejected');
  if again->'ticket'<>'null'::jsonb or (again->'payment'->>'operator_cents')::integer<>0 then raise exception 'FAIL rejection ticket'; end if;
  begin perform public.simulate_payment(current_setting('test.tourist_a')::uuid,current_setting('test.reject')::uuid,gen_random_uuid(),'approved');
    raise exception 'FAIL resurrect rejected'; exception when sqlstate 'PT409' then null; end;
end $$;
reset role;
update public.reservations set created_at=statement_timestamp()-interval '16 minutes',expires_at=statement_timestamp()-interval '1 minute'
where id=current_setting('test.late')::uuid;
set local role service_role;
do $$ begin
  begin perform public.simulate_payment(current_setting('test.tourist_a')::uuid,current_setting('test.late')::uuid,gen_random_uuid(),'approved');
    raise exception 'FAIL late approval'; exception when sqlstate 'PT409' then null; end;
end $$;
reset role;
-- Synthetic started trip: insert directly as SQL owner, never through application grants.
select set_config('test.started',gen_random_uuid()::text,true);
insert into public.departures(id,owner_id,tour_id,boat_id,starts_at,ends_at,capacity,charges,published)
select current_setting('test.started')::uuid,owner_id,tour_id,boat_id,now()-interval '1 hour',now()+interval '1 hour',capacity,charges,true
from public.departures where id=current_setting('test.departure')::uuid;
select set_config('test.started_booking',gen_random_uuid()::text,true);
insert into public.reservations(id,tourist_id,departure_id,operation_key,passengers,charges,unit_price_cents,total_cents,created_at,expires_at)
select current_setting('test.started_booking')::uuid,tourist_id,current_setting('test.started')::uuid,gen_random_uuid(),passengers,charges,unit_price_cents,total_cents,now(),now()+interval '15 minutes'
from public.reservations where id=current_setting('test.paid')::uuid;
set local role service_role;
do $$ begin
  begin perform public.simulate_payment(current_setting('test.tourist_a')::uuid,current_setting('test.started_booking')::uuid,gen_random_uuid(),'approved');
    raise exception 'FAIL started departure'; exception when sqlstate 'PT409' then null; end;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.tickets where reservation_id in(current_setting('test.paid')::uuid,current_setting('test.reject')::uuid,current_setting('test.late')::uuid,current_setting('test.started_booking')::uuid))<>1
    or (select count(*) from public.simulated_payments where reservation_id=current_setting('test.paid')::uuid)<>1 then raise exception 'FAIL duplicate/invalid ticket'; end if;
  if (public.departure_availability(current_setting('test.departure')::uuid)->>'available_seats')::integer<>9 then raise exception 'FAIL rejection/expiry release'; end if;
end $$;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.tourist_b'),'role','authenticated')::text,true);
set local role authenticated;
do $$ begin
  if exists(select 1 from public.tickets where reservation_id=current_setting('test.paid')::uuid)
    or exists(select 1 from public.simulated_payments where reservation_id=current_setting('test.paid')::uuid) then raise exception 'FAIL cross read'; end if;
  begin update public.tickets set code=gen_random_uuid(); raise exception 'FAIL direct ticket update'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
select 'PASS simulated payments: server-only disabled-by-default, ownership, event conflicts, one payment/ticket, exact fictitious split, rejection releases seats, expired/started denied, private tickets; fixtures rolled back' as result;

