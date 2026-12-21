-- Development only. Synthetic approvals test SQL eligibility, not physical file review.
begin;
select set_config('traveless.trip_a',gen_random_uuid()::text,true);
select set_config('traveless.trip_b',gen_random_uuid()::text,true);
select set_config('traveless.trip_boat',gen_random_uuid()::text,true);
select set_config('traveless.trip_other_boat',gen_random_uuid()::text,true);
select set_config('traveless.trip_tour',gen_random_uuid()::text,true);
select set_config('traveless.trip_other_tour',gen_random_uuid()::text,true);
select set_config('traveless.trip_permit',gen_random_uuid()::text,true);
select set_config('traveless.trip_charges','[{"kind":"included","label_es":"Viaje","label_en":"Trip","amount_cents":1250},{"kind":"included","label_es":"Guía","label_en":"Guide","amount_cents":250},{"kind":"external","label_es":"Balsa","label_en":"Raft","amount_cents":900},{"kind":"optional","label_es":"Traslado periférico","label_en":"Peripheral transfer","amount_cents":null}]',true);
insert into auth.users(id,email) select id,id::text || '@example.invalid' from
  (values(current_setting('traveless.trip_a')::uuid),(current_setting('traveless.trip_b')::uuid)) users(id);
update public.profiles set role='operator' where id in(current_setting('traveless.trip_a')::uuid,current_setting('traveless.trip_b')::uuid);
insert into public.boats(id,owner_id,name,capacity,kind,life_jackets,oxygen,radio) values
  (current_setting('traveless.trip_boat')::uuid,current_setting('traveless.trip_a')::uuid,'Trip A',10,'normal',10,true,true),
  (current_setting('traveless.trip_other_boat')::uuid,current_setting('traveless.trip_b')::uuid,'Trip B',10,'fast',10,true,true);
insert into public.tours(id,owner_id,destination_slug,name_es,name_en,duration_minutes) values
  (current_setting('traveless.trip_tour')::uuid,current_setting('traveless.trip_a')::uuid,'demo-taquile','SQL viaje','SQL trip',120),
  (current_setting('traveless.trip_other_tour')::uuid,current_setting('traveless.trip_b')::uuid,'demo-taquile','Otro','Other',120);
select set_config('request.jwt.claims',json_build_object('sub',current_setting('traveless.trip_a'),'role','authenticated')::text,true);
set local role authenticated;
do $$ declare denied boolean; begin
  if public.fare_total(current_setting('traveless.trip_charges')::jsonb)<>1500 then raise exception 'FAIL cents sum'; end if;
  denied:=false;
  begin perform public.create_departure(current_setting('traveless.trip_tour')::uuid,current_setting('traveless.trip_other_boat')::uuid,now()+interval '2 days',10,current_setting('traveless.trip_charges')::jsonb,false);
  exception when no_data_found then denied:=true; end;
  if not denied then raise exception 'FAIL foreign boat'; end if;
  denied:=false;
  begin perform public.create_departure(current_setting('traveless.trip_other_tour')::uuid,current_setting('traveless.trip_boat')::uuid,now()+interval '2 days',10,current_setting('traveless.trip_charges')::jsonb,false);
  exception when no_data_found then denied:=true; end;
  if not denied then raise exception 'FAIL foreign tour'; end if;
  denied:=false;
  begin perform public.create_departure(current_setting('traveless.trip_tour')::uuid,current_setting('traveless.trip_boat')::uuid,now()+interval '2 days',11,current_setting('traveless.trip_charges')::jsonb,false);
  exception when invalid_parameter_value then denied:=true; end;
  if not denied then raise exception 'FAIL capacity'; end if;
  denied:=false;
  begin perform public.create_departure(current_setting('traveless.trip_tour')::uuid,current_setting('traveless.trip_boat')::uuid,now()-interval '1 day',10,current_setting('traveless.trip_charges')::jsonb,false);
  exception when invalid_parameter_value then denied:=true; end;
  if not denied then raise exception 'FAIL past'; end if;
  denied:=false;
  begin perform public.create_departure(current_setting('traveless.trip_tour')::uuid,current_setting('traveless.trip_boat')::uuid,now()+interval '2 days',10,current_setting('traveless.trip_charges')::jsonb,true);
  exception when invalid_parameter_value then denied:=true; end;
  if not denied then raise exception 'FAIL unapproved'; end if;
end $$;
select set_config('traveless.trip_draft',(public.create_departure(current_setting('traveless.trip_tour')::uuid,current_setting('traveless.trip_boat')::uuid,now()+interval '2 days',10,current_setting('traveless.trip_charges')::jsonb,false)).id::text,true);
reset role;
insert into public.boat_permits(id,boat_id,owner_id,expires_on,mime_type,byte_size,status,reviewed_by,reviewed_at)
values(current_setting('traveless.trip_permit')::uuid,current_setting('traveless.trip_boat')::uuid,current_setting('traveless.trip_a')::uuid,current_date+10,'application/pdf',50,'approved',current_setting('traveless.trip_a')::uuid,now());
set local role authenticated;
select set_config('traveless.trip_public',(public.create_departure(current_setting('traveless.trip_tour')::uuid,current_setting('traveless.trip_boat')::uuid,now()+interval '2 days',10,current_setting('traveless.trip_charges')::jsonb,true)).id::text,true);
do $$ declare denied boolean:=false; begin
  begin update public.boats set capacity=9 where id=current_setting('traveless.trip_boat')::uuid;
  exception when invalid_parameter_value then denied:=true; end;
  if not denied then raise exception 'FAIL boat reduction'; end if;
  denied:=false;
  begin update public.departures set published=true;
  exception when insufficient_privilege then denied:=true; end;
  if not denied then raise exception 'FAIL direct departure write'; end if;
end $$;
reset role;
set local role anon;
do $$ declare listing jsonb; item jsonb; begin
  listing:=public.public_departures('es');
  if exists(select 1 from jsonb_array_elements(listing) where value->>'id'=current_setting('traveless.trip_draft')) then raise exception 'FAIL public draft'; end if;
  select value into item from jsonb_array_elements(listing) where value->>'id'=current_setting('traveless.trip_public');
  if item is null or (item->>'price_per_passenger_cents')::integer<>1500 or item ? 'owner_id' or item ? 'object_path'
    or item->>'external_costs_notice' not like '%balsa%' then raise exception 'FAIL public fare'; end if;
  select value into item from jsonb_array_elements(public.public_departures('en')) where value->>'id'=current_setting('traveless.trip_public');
  if item->>'tour'<>'SQL trip' then raise exception 'FAIL English'; end if;
end $$;
reset role;
update public.boat_permits set status='rejected' where id=current_setting('traveless.trip_permit')::uuid;
set local role anon;
do $$ begin
  if exists(select 1 from jsonb_array_elements(public.public_departures('es')) where value->>'id'=current_setting('traveless.trip_public')) then raise exception 'FAIL revoked permit visibility'; end if;
end $$;
reset role;
rollback;
select 'PASS departures: cents exclude extras, ownership/capacity/schedule checked, approved permit required, drafts private, es/en public projection, capacity reduction blocked, revoked permit hidden; fixtures rolled back' as result;
