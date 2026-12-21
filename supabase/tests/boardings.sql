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
values(current_setting('test.boat')::uuid,current_setting('test.operator')::uuid,'T12 SQL',10,'normal',10,true,true);
insert into public.tours(id,owner_id,destination_slug,name_es,name_en,duration_minutes)
values(current_setting('test.tour')::uuid,current_setting('test.operator')::uuid,'demo-taquile','Prueba SQL','SQL test',120);
insert into public.departures(id,owner_id,tour_id,boat_id,starts_at,ends_at,capacity,charges,published)
values(current_setting('test.departure')::uuid,current_setting('test.operator')::uuid,current_setting('test.tour')::uuid,current_setting('test.boat')::uuid,
now()+interval '2 days',now()+interval '2 days 2 hours',10,
'[{"kind":"included","label_es":"Viaje","label_en":"Trip","amount_cents":1501},{"kind":"external","label_es":"Balsa","label_en":"Raft","amount_cents":900}]',true);

insert into public.boat_permits(id,boat_id,owner_id,expires_on,mime_type,byte_size,status,reviewed_by,reviewed_at)
values(current_setting('test.permit')::uuid,current_setting('test.boat')::uuid,current_setting('test.operator')::uuid,current_date+20,'application/pdf',50,'approved',current_setting('test.operator')::uuid,now());
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.tourist_a'),'role','authenticated')::text,true);
-- Synthetic paid tickets isolate boarding logic; payment integrity is covered by T11.
select set_config('test.other_departure',gen_random_uuid()::text,true);
insert into public.departures(id,owner_id,tour_id,boat_id,starts_at,ends_at,capacity,charges,published)
select current_setting('test.other_departure')::uuid,owner_id,tour_id,boat_id,starts_at+interval '1 day',ends_at+interval '1 day',capacity,charges,published
from public.departures where id=current_setting('test.departure')::uuid;
do $$ declare n text; rid uuid; begin
  foreach n in array array['paid','second','pending','foreign'] loop
    rid:=gen_random_uuid(); perform set_config('test.'||n,rid::text,true);
    insert into public.reservations(id,tourist_id,departure_id,operation_key,passengers,status,charges,unit_price_cents,total_cents,created_at,expires_at)
    values(rid,current_setting('test.tourist_a')::uuid,
      case when n='foreign' then current_setting('test.other_departure')::uuid else current_setting('test.departure')::uuid end,
      gen_random_uuid(),2,case when n='pending' then 'pending' else 'confirmed' end,'[]',1501,3002,now(),now()+interval '15 minutes');
    insert into public.tickets(reservation_id) values(rid);
    perform set_config('test.'||n||'_code',(select code::text from public.tickets where reservation_id=rid),true);
  end loop;
end $$;
select set_config('test.event',gen_random_uuid()::text,true);
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.operator'),'role','authenticated')::text,true);
set local role authenticated;
do $$ declare manifest jsonb; first jsonb; again jsonb; events jsonb; begin
  manifest:=public.boarding_manifest(current_setting('test.departure')::uuid);
  if jsonb_array_length(manifest->'tickets')<>2 or manifest::text like '%tourist_id%' or manifest::text like '%email%'
    or manifest::text like '%amount%' then raise exception 'FAIL minimum confirmed manifest'; end if;
  events:=jsonb_build_array(jsonb_build_object('event_id',current_setting('test.event'),'ticket_code',current_setting('test.paid_code')));
  first:=public.sync_boardings(current_setting('test.departure')::uuid,events);
  again:=public.sync_boardings(current_setting('test.departure')::uuid,events);
  if first is distinct from again or first->0->>'boarded_at' is null then raise exception 'FAIL replay'; end if;
  again:=public.sync_boardings(current_setting('test.departure')::uuid,
    jsonb_build_array(jsonb_build_object('event_id',gen_random_uuid(),'ticket_code',current_setting('test.paid_code'))));
  if first->0->>'boarded_at' is distinct from again->0->>'boarded_at' then raise exception 'FAIL duplicate boarding'; end if;
  begin perform public.sync_boardings(current_setting('test.departure')::uuid,
    jsonb_build_array(jsonb_build_object('event_id',current_setting('test.event'),'ticket_code',current_setting('test.second_code'))));
    raise exception 'FAIL event conflict'; exception when sqlstate 'PT409' then null; end;
  begin perform public.sync_boardings(current_setting('test.departure')::uuid,
    jsonb_build_array(jsonb_build_object('event_id',gen_random_uuid(),'ticket_code',current_setting('test.pending_code'))));
    raise exception 'FAIL pending ticket'; exception when no_data_found then null; end;
  -- Valid first item followed by foreign ticket: entire batch must roll back.
  begin perform public.sync_boardings(current_setting('test.departure')::uuid,
    jsonb_build_array(jsonb_build_object('event_id',gen_random_uuid(),'ticket_code',current_setting('test.second_code')),
      jsonb_build_object('event_id',gen_random_uuid(),'ticket_code',current_setting('test.foreign_code'))));
    raise exception 'FAIL foreign ticket'; exception when no_data_found then null; end;
  begin perform public.sync_boardings(current_setting('test.departure')::uuid,'[]');
    raise exception 'FAIL empty batch'; exception when invalid_parameter_value then null; end;
  begin perform public.sync_boardings(current_setting('test.departure')::uuid,'[{"event_id":null}]');
    raise exception 'FAIL invalid RPC input'; exception when invalid_parameter_value then null; end;
  begin insert into public.boardings(reservation_id,operator_id) values(current_setting('test.second')::uuid,auth.uid());
    raise exception 'FAIL direct write'; exception when insufficient_privilege then null; end;
  begin perform * from public.boarding_events;
    raise exception 'FAIL event disclosure'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.boardings where reservation_id in(current_setting('test.paid')::uuid,current_setting('test.second')::uuid))<>1
    then raise exception 'FAIL uniqueness or batch rollback'; end if;
end $$;
-- Same owner after role revocation must lose access, including retries.
update public.profiles set role='tourist' where id=current_setting('test.operator')::uuid;
set local role authenticated;
do $$ begin
  begin perform public.boarding_manifest(current_setting('test.departure')::uuid);
    raise exception 'FAIL revoked manifest'; exception when insufficient_privilege then null; end;
  begin perform public.sync_boardings(current_setting('test.departure')::uuid,
    jsonb_build_array(jsonb_build_object('event_id',current_setting('test.event'),'ticket_code',current_setting('test.paid_code'))));
    raise exception 'FAIL revoked retry'; exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.profiles set role='operator' where id=current_setting('test.tourist_b')::uuid;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.tourist_b'),'role','authenticated')::text,true);
set local role authenticated;
do $$ begin
  begin perform public.boarding_manifest(current_setting('test.departure')::uuid);
    raise exception 'FAIL foreign operator manifest'; exception when no_data_found then null; end;
  begin perform public.sync_boardings(current_setting('test.departure')::uuid,
    jsonb_build_array(jsonb_build_object('event_id',gen_random_uuid(),'ticket_code',current_setting('test.paid_code'))));
    raise exception 'FAIL foreign operator boarding'; exception when no_data_found then null; end;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform public.boarding_manifest(current_setting('test.departure')::uuid);
    raise exception 'FAIL anonymous manifest'; exception when insufficient_privilege then null; end;
  begin perform public.sync_boardings(current_setting('test.departure')::uuid,'[]');
    raise exception 'FAIL anonymous sync'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'PASS boardings: minimal confirmed manifest, owner only, revoked operator denied, event conflicts, one boarding per ticket, atomic batch and replay, pending/foreign denied, private tables; fixtures rolled back' as result;
rollback;
