-- Development only: synthetic records, all changes rolled back.
begin;
do $$ declare v_name text; begin
  foreach v_name in array array['tourist_a','tourist_b','operator','other_operator','boat','tour','past','open','future'] loop
    perform set_config('test.'||v_name,gen_random_uuid()::text,true);
  end loop;
end $$;
insert into auth.users(id,email)
select u.id,u.id::text||'@example.invalid' from (values
  (current_setting('test.tourist_a')::uuid),(current_setting('test.tourist_b')::uuid),
  (current_setting('test.operator')::uuid),(current_setting('test.other_operator')::uuid)) u(id);
update public.profiles as p set role='operator' where p.id in(current_setting('test.operator')::uuid,current_setting('test.other_operator')::uuid);
insert into public.boats(id,owner_id,name,capacity,kind,life_jackets,oxygen,radio)
values(current_setting('test.boat')::uuid,current_setting('test.operator')::uuid,'T14 SQL',10,'normal',10,true,true);
insert into public.tours(id,owner_id,destination_slug,name_es,name_en,duration_minutes)
values(current_setting('test.tour')::uuid,current_setting('test.operator')::uuid,'demo-taquile','T14 SQL','T14 SQL',60);
insert into public.departures(id,owner_id,tour_id,boat_id,starts_at,ends_at,capacity,charges,published)
select d.id,current_setting('test.operator')::uuid,current_setting('test.tour')::uuid,current_setting('test.boat')::uuid,
  d.ends_at-interval '1 hour',d.ends_at,10,'[{"kind":"included","label_es":"Viaje","label_en":"Trip","amount_cents":1000}]',true
from (values(current_setting('test.past')::uuid,now()-interval '1 hour'),
  (current_setting('test.open')::uuid,now()-interval '2 hours'),
  (current_setting('test.future')::uuid,now()+interval '1 day')) d(id,ends_at);

-- Synthetic tickets isolate review eligibility from the already-tested payment simulator.
do $$ declare v_name text; v_id uuid; begin
  foreach v_name in array array['eligible','unboarded','pending','uncompleted','foreign'] loop
    v_id:=gen_random_uuid();perform set_config('test.'||v_name,v_id::text,true);
    insert into public.reservations(id,tourist_id,departure_id,operation_key,passengers,status,charges,unit_price_cents,total_cents,created_at,expires_at)
    values(v_id,case when v_name='foreign' then current_setting('test.tourist_b')::uuid else current_setting('test.tourist_a')::uuid end,
      case when v_name='uncompleted' then current_setting('test.open')::uuid else current_setting('test.past')::uuid end,
      gen_random_uuid(),1,case when v_name='pending' then 'pending' else 'confirmed' end,'[]',1000,1000,now(),now()+interval '15 minutes');
    insert into public.tickets(reservation_id) values(v_id);
    if v_name<>'unboarded' then
      insert into public.boardings(reservation_id,operator_id) values(v_id,current_setting('test.operator')::uuid);
    end if;
  end loop;
end $$;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.other_operator'),'role','authenticated')::text,true);
set local role authenticated;
do $$ begin
  begin perform public.complete_departure(current_setting('test.past')::uuid);
    raise exception 'FAIL foreign operator'; exception when no_data_found then null; end;
end $$;
reset role;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.operator'),'role','authenticated')::text,true);
set local role authenticated;
do $$ declare v_first public.departures; v_again public.departures; begin
  begin perform public.complete_departure(null);
    raise exception 'FAIL null departure'; exception when invalid_parameter_value then null; end;
  begin perform public.complete_departure(gen_random_uuid());
    raise exception 'FAIL unknown departure'; exception when no_data_found then null; end;
  begin perform public.complete_departure(current_setting('test.future')::uuid);
    raise exception 'FAIL early completion'; exception when sqlstate 'PT409' then null; end;
  v_first:=public.complete_departure(current_setting('test.past')::uuid);
  v_again:=public.complete_departure(current_setting('test.past')::uuid);
  if v_first.completed_at is null or v_first.completed_at<v_first.ends_at or v_first.completed_at is distinct from v_again.completed_at then
    raise exception 'FAIL completion or retry'; end if;
  begin update public.departures as d set completed_at=now() where d.id=current_setting('test.future')::uuid;
    raise exception 'FAIL direct completion'; exception when insufficient_privilege then null; end;
  begin perform public.create_review(current_setting('test.eligible')::uuid,5,'test');
    raise exception 'FAIL operator review'; exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.profiles as p set role='tourist' where p.id=current_setting('test.operator')::uuid;
set local role authenticated;
do $$ begin
  begin perform public.complete_departure(current_setting('test.past')::uuid);
    raise exception 'FAIL revoked completion replay'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.tourist_a'),'role','authenticated')::text,true);
set local role authenticated;
do $$ declare v_name text; v_review public.reviews; v_rating integer; begin
  foreach v_name in array array['pending','unboarded','uncompleted'] loop
    begin perform public.create_review(current_setting('test.'||v_name)::uuid,5,'test');
      raise exception 'FAIL missing prerequisite %',v_name; exception when sqlstate 'PT409' then null; end;
  end loop;
  begin perform public.create_review(current_setting('test.foreign')::uuid,5,'test');
    raise exception 'FAIL foreign reservation'; exception when no_data_found then null; end;
  foreach v_rating in array array[0,6,null::integer] loop
    begin perform public.create_review(current_setting('test.eligible')::uuid,v_rating,'test');
      raise exception 'FAIL invalid rating'; exception when invalid_parameter_value then null; end;
  end loop;
  begin perform public.create_review(current_setting('test.eligible')::uuid,5,repeat('x',2001));
    raise exception 'FAIL excessive comment'; exception when invalid_parameter_value then null; end;
  begin perform public.create_review(current_setting('test.eligible')::uuid,5,null);
    raise exception 'FAIL null comment'; exception when invalid_parameter_value then null; end;
  v_review:=public.create_review(current_setting('test.eligible')::uuid,5,'<script>alert(1)</script>');
  if v_review.tourist_id<>auth.uid() or v_review.rating<>5 or v_review.comment<>'<script>alert(1)</script>' then
    raise exception 'FAIL review values'; end if;
  if (select count(*) from public.reviews r)<>1 then raise exception 'FAIL own read'; end if;
  begin perform public.create_review(current_setting('test.eligible')::uuid,4,'changed');
    raise exception 'FAIL duplicate review'; exception when sqlstate 'PT409' then null; end;
  begin insert into public.reviews(reservation_id,tourist_id,rating,comment)
    values(current_setting('test.unboarded')::uuid,auth.uid(),5,'bypass');
    raise exception 'FAIL direct insert'; exception when insufficient_privilege then null; end;
  begin update public.reviews as r set rating=1 where r.reservation_id=current_setting('test.eligible')::uuid;
    raise exception 'FAIL direct update'; exception when insufficient_privilege then null; end;
  begin delete from public.reviews as r where r.reservation_id=current_setting('test.eligible')::uuid;
    raise exception 'FAIL direct delete'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.tourist_b'),'role','authenticated')::text,true);
set local role authenticated;
do $$ begin
  if exists(select 1 from public.reviews r) then raise exception 'FAIL cross read'; end if;
  begin perform public.create_review(current_setting('test.eligible')::uuid,5,'foreign');
    raise exception 'FAIL foreign duplicate'; exception when no_data_found then null; end;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform public.complete_departure(current_setting('test.past')::uuid);
    raise exception 'FAIL anonymous completion'; exception when insufficient_privilege then null; end;
  begin perform public.create_review(current_setting('test.eligible')::uuid,5,'test');
    raise exception 'FAIL anonymous review'; exception when insufficient_privilege then null; end;
  begin perform r.reservation_id from public.reviews r;
    raise exception 'FAIL anonymous read'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'PASS reviews: owner-only completion after end, stable replay, revoked role denied, confirmed boarded completed own booking only, unique review, bounded input, private reads and no direct writes; fixtures rolled back' as result;
rollback;
