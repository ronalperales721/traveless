-- Development only: synthetic fixtures and every mutation roll back.
begin;
do $$ declare v_name text; begin
  foreach v_name in array array['tourist','other','operator','boat','tour','departure','paid','late','mismatch','attempt','late_attempt','mismatch_attempt'] loop
    perform set_config('test.'||v_name,gen_random_uuid()::text,true);
  end loop;
end $$;
insert into auth.users(id,email) select u.id,u.id::text||'@example.invalid' from
  (values(current_setting('test.tourist')::uuid),(current_setting('test.other')::uuid),(current_setting('test.operator')::uuid)) u(id);
update public.profiles p set role='operator' where p.id=current_setting('test.operator')::uuid;
insert into public.boats(id,owner_id,name,capacity,kind,life_jackets,oxygen,radio)
values(current_setting('test.boat')::uuid,current_setting('test.operator')::uuid,'Stripe TEST SQL',10,'normal',10,true,true);
insert into public.tours(id,owner_id,destination_slug,name_es,name_en,duration_minutes)
values(current_setting('test.tour')::uuid,current_setting('test.operator')::uuid,'demo-taquile','Prueba','Test',120);
insert into public.departures(id,owner_id,tour_id,boat_id,starts_at,ends_at,capacity,charges,published)
values(current_setting('test.departure')::uuid,current_setting('test.operator')::uuid,current_setting('test.tour')::uuid,current_setting('test.boat')::uuid,
now()+interval '2 days',now()+interval '2 days 2 hours',10,
'[{"kind":"included","label_es":"Viaje","label_en":"Trip","amount_cents":1501}]',true);
insert into public.boat_permits(id,boat_id,owner_id,expires_on,mime_type,byte_size,status,reviewed_by,reviewed_at)
values(gen_random_uuid(),current_setting('test.boat')::uuid,current_setting('test.operator')::uuid,current_date+20,'application/pdf',50,'approved',current_setting('test.operator')::uuid,now());
insert into public.reservations(id,tourist_id,departure_id,operation_key,passengers,charges,unit_price_cents,total_cents,created_at,expires_at)
select r.id,current_setting('test.tourist')::uuid,current_setting('test.departure')::uuid,gen_random_uuid(),1,
'[{"kind":"included","label_es":"Viaje","label_en":"Trip","amount_cents":1501}]'::jsonb,1501,1501,now(),now()+interval '15 minutes'
from (values(current_setting('test.paid')::uuid),(current_setting('test.late')::uuid),(current_setting('test.mismatch')::uuid)) r(id);
set local role service_role;
do $$ declare v_first jsonb; v_again jsonb; begin
  begin perform public.stripe_test_prepare(current_setting('test.other')::uuid,current_setting('test.paid')::uuid,gen_random_uuid());
    raise exception 'FAIL foreign prepare'; exception when no_data_found then null; end;
  v_first:=public.stripe_test_prepare(current_setting('test.tourist')::uuid,current_setting('test.paid')::uuid,current_setting('test.attempt')::uuid);
  v_again:=public.stripe_test_prepare(current_setting('test.tourist')::uuid,current_setting('test.paid')::uuid,gen_random_uuid());
  if v_first is distinct from v_again or (v_first->>'amount_cents')::integer<>1501 then raise exception 'FAIL stable attempt snapshot'; end if;
  perform public.stripe_test_prepare(current_setting('test.tourist')::uuid,current_setting('test.late')::uuid,current_setting('test.late_attempt')::uuid);
  perform public.stripe_test_prepare(current_setting('test.tourist')::uuid,current_setting('test.mismatch')::uuid,current_setting('test.mismatch_attempt')::uuid);
  begin perform public.stripe_test_complete('evt_bad',current_setting('test.attempt')::uuid,'cs_live_bad','pi_bad',1501,'PEN');
    raise exception 'FAIL live session'; exception when invalid_parameter_value then null; end;
  begin perform public.stripe_test_complete('evt_bad',current_setting('test.attempt')::uuid,'cs_test_bad','pi_bad',1,'PEN');
    raise exception 'FAIL amount mismatch'; exception when invalid_parameter_value then null; end;
  begin perform public.stripe_test_complete('evt_bad',current_setting('test.attempt')::uuid,'cs_test_bad','pi_bad',1501,'USD');
    raise exception 'FAIL currency mismatch'; exception when invalid_parameter_value then null; end;
  v_first:=public.stripe_test_complete('evt_paid',current_setting('test.attempt')::uuid,'cs_test_paid','pi_paid',1501,'PEN');
  v_again:=public.stripe_test_complete('evt_paid',current_setting('test.attempt')::uuid,'cs_test_paid','pi_paid',1501,'PEN');
  if v_first is distinct from v_again or v_first->>'status'<>'confirmed' then raise exception 'FAIL paid replay'; end if;
  v_again:=public.stripe_test_complete('evt_paid_again',current_setting('test.attempt')::uuid,'cs_test_paid','pi_paid',1501,'PEN');
  if v_first is distinct from v_again then raise exception 'FAIL new event duplicates payment'; end if;
  begin perform public.stripe_test_complete('evt_paid',current_setting('test.mismatch_attempt')::uuid,'cs_test_other','pi_other',1501,'PEN');
    raise exception 'FAIL event reused'; exception when sqlstate 'PT409' then null; end;
  begin perform public.stripe_test_complete('evt_new',current_setting('test.attempt')::uuid,'cs_test_other','pi_other',1501,'PEN');
    raise exception 'FAIL altered payment'; exception when sqlstate 'PT409' then null; end;
end $$;
reset role;
update public.reservations r set created_at=now()-interval '16 minutes',expires_at=now()-interval '1 minute' where r.id=current_setting('test.late')::uuid;
set local role service_role;
do $$ declare v_result jsonb; begin
  v_result:=public.stripe_test_complete('evt_late',current_setting('test.late_attempt')::uuid,'cs_test_late','pi_late',1501,'PEN');
  if v_result->>'status'<>'refund_required' then raise exception 'FAIL late payment confirmed'; end if;
end $$;
reset role;
-- Revocation is tested independently from the elapsed deadline above.
update public.boat_permits bp set status='rejected' where bp.boat_id=current_setting('test.boat')::uuid;
set local role service_role;
do $$ declare v_result jsonb; begin
  v_result:=public.stripe_test_complete('evt_ineligible',current_setting('test.mismatch_attempt')::uuid,'cs_test_ineligible','pi_ineligible',1501,'PEN');
  if v_result->>'status'<>'refund_required' then raise exception 'FAIL revoked permit confirmed'; end if;
  begin perform public.stripe_test_refunded(current_setting('test.late_attempt')::uuid,'pi_wrong','re_late');
    raise exception 'FAIL refund wrong payment'; exception when sqlstate 'PT409' then null; end;
  v_result:=public.stripe_test_refunded(current_setting('test.late_attempt')::uuid,'pi_late','re_late');
  if v_result->>'status'<>'refunded' then raise exception 'FAIL refund'; end if;
  if v_result is distinct from public.stripe_test_refunded(current_setting('test.late_attempt')::uuid,'pi_late','re_late') then raise exception 'FAIL refund replay'; end if;
  v_result:=public.stripe_test_complete('evt_late_replay',current_setting('test.late_attempt')::uuid,'cs_test_late','pi_late',1501,'PEN');
  if v_result->>'status'<>'refunded' then raise exception 'FAIL refund lost on replay'; end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.tickets t where t.reservation_id in(current_setting('test.paid')::uuid,current_setting('test.late')::uuid,current_setting('test.mismatch')::uuid))<>1 then
    raise exception 'FAIL duplicate or ineligible tickets'; end if;
end $$;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.tourist'),'role','authenticated')::text,true);
set local role authenticated;
do $$ begin
  if (select count(*) from public.stripe_test_attempts a where a.tourist_id=auth.uid())<>3 then raise exception 'FAIL own read'; end if;
  begin perform public.stripe_test_prepare(auth.uid(),current_setting('test.paid')::uuid,gen_random_uuid());
    raise exception 'FAIL client RPC'; exception when insufficient_privilege then null; end;
  begin update public.stripe_test_attempts a set status='confirmed' where a.id=current_setting('test.late_attempt')::uuid;
    raise exception 'FAIL client write'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.stripe_test_events e;
    raise exception 'FAIL client events'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('test.other'),'role','authenticated')::text,true);
set local role authenticated;
do $$ begin
  if exists(select 1 from public.stripe_test_attempts a where a.tourist_id=current_setting('test.tourist')::uuid) then raise exception 'FAIL cross read'; end if;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform 1 from public.stripe_test_attempts a;
    raise exception 'FAIL anonymous read'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
select 'PASS Stripe TEST SQL: server-only attempts, stable replay, exact money, event conflicts, one ticket, late/ineligible refund and replay, private records; fixtures rolled back' as result;
