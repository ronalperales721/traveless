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
values(current_setting('test.boat')::uuid,current_setting('test.operator')::uuid,'T09 SQL',3,'normal',3,true,true);
insert into public.tours(id,owner_id,destination_slug,name_es,name_en,duration_minutes)
values(current_setting('test.tour')::uuid,current_setting('test.operator')::uuid,'demo-taquile','Prueba SQL','SQL test',120);
insert into public.departures(id,owner_id,tour_id,boat_id,starts_at,ends_at,capacity,charges,published)
values(current_setting('test.departure')::uuid,current_setting('test.operator')::uuid,current_setting('test.tour')::uuid,current_setting('test.boat')::uuid,
now()+interval '2 days',now()+interval '2 days 2 hours',3,
'[{"kind":"included","label_es":"Viaje","label_en":"Trip","amount_cents":1500},{"kind":"external","label_es":"Balsa","label_en":"Raft","amount_cents":900}]',true);

select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.tourist_a'),'role','authenticated')::text,true);
set local role authenticated;
do $$ begin
  begin perform public.reserve_departure(current_setting('test.departure')::uuid,2,current_setting('test.key')::uuid);
    raise exception 'FAIL missing permit'; exception when sqlstate 'PT409' then null; end;
end $$;
reset role;
insert into public.boat_permits(id,boat_id,owner_id,expires_on,mime_type,byte_size,status,reviewed_by,reviewed_at)
values(current_setting('test.permit')::uuid,current_setting('test.boat')::uuid,current_setting('test.operator')::uuid,current_date+20,'application/pdf',50,'approved',current_setting('test.operator')::uuid,now());
update public.departures set published=false where id=current_setting('test.departure')::uuid;
set local role authenticated;
do $$ begin
  begin perform public.reserve_departure(current_setting('test.departure')::uuid,1,gen_random_uuid());
    raise exception 'FAIL draft'; exception when no_data_found then null; end;
end $$;
reset role;
update public.departures set published=true,starts_at=now()-interval '1 hour' where id=current_setting('test.departure')::uuid;
set local role authenticated;
do $$ begin
  begin perform public.reserve_departure(current_setting('test.departure')::uuid,1,gen_random_uuid());
    raise exception 'FAIL started'; exception when sqlstate 'PT409' then null; end;
end $$;
reset role;
update public.departures set starts_at=now()+interval '2 days' where id=current_setting('test.departure')::uuid;
set local role authenticated;
do $$ declare first public.reservations; repeated public.reservations; begin
  first:=public.reserve_departure(current_setting('test.departure')::uuid,2,current_setting('test.key')::uuid);
  repeated:=public.reserve_departure(current_setting('test.departure')::uuid,2,current_setting('test.key')::uuid);
  if first.id<>repeated.id or first.total_cents<>3000 or first.unit_price_cents<>1500 or jsonb_array_length(first.charges)<>2
    or first.expires_at<>first.created_at+interval '15 minutes' then raise exception 'FAIL snapshot/idempotency'; end if;
  perform set_config('test.reservation',first.id::text,true);
  begin perform public.reserve_departure(current_setting('test.departure')::uuid,1,current_setting('test.key')::uuid);
    raise exception 'FAIL changed passengers'; exception when sqlstate 'PT409' then null; end;
  begin perform public.reserve_departure(gen_random_uuid(),2,current_setting('test.key')::uuid);
    raise exception 'FAIL changed departure'; exception when sqlstate 'PT409' then null; end;
  begin perform public.reserve_departure(current_setting('test.departure')::uuid,2,gen_random_uuid());
    raise exception 'FAIL oversale'; exception when sqlstate 'PT409' then null; end;
  begin perform public.reserve_departure(current_setting('test.departure')::uuid,0,gen_random_uuid());
    raise exception 'FAIL zero passengers'; exception when invalid_parameter_value then null; end;
  begin update public.reservations set total_cents=1;
    raise exception 'FAIL direct update'; exception when insufficient_privilege then null; end;
  begin insert into public.reservations select * from public.reservations;
    raise exception 'FAIL direct insert'; exception when insufficient_privilege then null; end;
  begin delete from public.reservations;
    raise exception 'FAIL direct delete'; exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.boat_permits set status='rejected' where id=current_setting('test.permit')::uuid;
set local role authenticated;
do $$ begin
  begin perform public.reserve_departure(current_setting('test.departure')::uuid,1,gen_random_uuid());
    raise exception 'FAIL rejected permit'; exception when sqlstate 'PT409' then null; end;
end $$;
reset role;
update public.boat_permits set status='approved',expires_on=current_date-1 where id=current_setting('test.permit')::uuid;
set local role authenticated;
do $$ begin
  begin perform public.reserve_departure(current_setting('test.departure')::uuid,1,gen_random_uuid());
    raise exception 'FAIL expired permit'; exception when sqlstate 'PT409' then null; end;
end $$;
reset role;
update public.boat_permits set expires_on=current_date+20 where id=current_setting('test.permit')::uuid;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.tourist_b'),'role','authenticated')::text,true);
set local role authenticated;
do $$ begin
  if exists(select 1 from public.reservations where id=current_setting('test.reservation')::uuid) then raise exception 'FAIL cross read'; end if;
  perform public.reserve_departure(current_setting('test.departure')::uuid,1,current_setting('test.key')::uuid);
end $$;
reset role;
do $$ begin
  if (select sum(passengers) from public.reservations where departure_id=current_setting('test.departure')::uuid)<>3 then raise exception 'FAIL capacity total'; end if;
  begin update public.departures set capacity=1 where id=current_setting('test.departure')::uuid;
    raise exception 'FAIL incompatible departure edit'; exception when sqlstate 'PT409' then null; end;
  begin update public.departures set charges='[{"kind":"included","label_es":"Otro","label_en":"Other","amount_cents":1}]' where id=current_setting('test.departure')::uuid;
    raise exception 'FAIL price edit'; exception when sqlstate 'PT409' then null; end;
end $$;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.operator'),'role','authenticated')::text,true);
set local role authenticated;
do $$ begin
  if exists(select 1 from public.reservations where departure_id=current_setting('test.departure')::uuid) then raise exception 'FAIL operator reads passengers'; end if;
  begin perform public.reserve_departure(current_setting('test.departure')::uuid,1,gen_random_uuid());
    raise exception 'FAIL operator booking'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform public.reserve_departure(current_setting('test.departure')::uuid,1,gen_random_uuid());
    raise exception 'FAIL anonymous booking'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
select 'PASS reservations: capacity, idempotency/conflicts, price snapshot, own reads, direct writes denied, approved valid permit required, incompatible edits denied; fixtures rolled back' as result;
