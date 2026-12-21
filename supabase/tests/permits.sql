-- Cloud development only. Metadata fixtures rolled back; no physical Storage files created.
begin;
select set_config('traveless.permit_admin',gen_random_uuid()::text,true);
select set_config('traveless.permit_a',gen_random_uuid()::text,true);
select set_config('traveless.permit_b',gen_random_uuid()::text,true);
select set_config('traveless.permit_id',gen_random_uuid()::text,true);
select set_config('traveless.permit_expired',gen_random_uuid()::text,true);
select set_config('traveless.permit_boat',gen_random_uuid()::text,true);
insert into auth.users(id,email) select id,id::text || '@example.invalid' from
  (values(current_setting('traveless.permit_admin')::uuid),(current_setting('traveless.permit_a')::uuid),(current_setting('traveless.permit_b')::uuid)) actors(id);
update public.profiles set role='operator' where id in (current_setting('traveless.permit_a')::uuid,current_setting('traveless.permit_b')::uuid);
update public.profiles set role='administrator' where id=current_setting('traveless.permit_admin')::uuid;
insert into public.boats(id,owner_id,name,capacity,kind,life_jackets,oxygen,radio)
values(current_setting('traveless.permit_boat')::uuid,current_setting('traveless.permit_a')::uuid,'Permit fixture',10,'normal',10,true,true);
select set_config('request.jwt.claims',json_build_object('sub',current_setting('traveless.permit_a'),'role','authenticated')::text,true);
set local role authenticated;
insert into public.boat_permits(id,boat_id,owner_id,expires_on,mime_type,byte_size) values
  (current_setting('traveless.permit_id')::uuid,current_setting('traveless.permit_boat')::uuid,auth.uid(),current_date+30,'application/pdf',50),
  (current_setting('traveless.permit_expired')::uuid,current_setting('traveless.permit_boat')::uuid,auth.uid(),current_date-1,'application/pdf',50);
do $$ declare denied boolean := false; begin
  if (select count(*) from public.boat_permits) <> 2 then raise exception 'FAIL owner read'; end if;
  begin perform public.review_boat_permit(current_setting('traveless.permit_id')::uuid,'approved');
  exception when insufficient_privilege then denied:=true; end;
  if not denied then raise exception 'FAIL operator approval'; end if;
  denied:=false;
  begin update public.boat_permits set expires_on=current_date+100;
  exception when insufficient_privilege then denied:=true; end;
  if not denied then raise exception 'FAIL document mutation'; end if;
end $$;
reset role;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('traveless.permit_b'),'role','authenticated')::text,true);
set local role authenticated;
do $$ declare denied boolean:=false; begin
  if exists(select 1 from public.boat_permits) then raise exception 'FAIL cross read'; end if;
  begin insert into public.boat_permits(id,boat_id,owner_id,expires_on,mime_type,byte_size)
    values(gen_random_uuid(),current_setting('traveless.permit_boat')::uuid,auth.uid(),current_date+30,'image/png',50);
  exception when insufficient_privilege then denied:=true; end;
  if not denied then raise exception 'FAIL cross boat upload'; end if;
end $$;
reset role;
select set_config('request.jwt.claims',json_build_object('sub',current_setting('traveless.permit_admin'),'role','authenticated')::text,true);
set local role authenticated;
do $$ declare denied boolean:=false; begin
  if (select count(*) from public.boat_permits where id in (current_setting('traveless.permit_id')::uuid,current_setting('traveless.permit_expired')::uuid)) <> 2 then
    raise exception 'FAIL admin read'; end if;
  begin perform public.review_boat_permit(current_setting('traveless.permit_id')::uuid,'approved');
  exception when invalid_parameter_value then denied:=true; end;
  if not denied then raise exception 'FAIL missing file approved'; end if;
  denied:=false;
  begin perform public.review_boat_permit(current_setting('traveless.permit_expired')::uuid,'approved');
  exception when invalid_parameter_value then denied:=true; end;
  if not denied then raise exception 'FAIL expired file approved'; end if;
  perform public.review_boat_permit(current_setting('traveless.permit_id')::uuid,'rejected');
  if not exists(select 1 from public.boat_permits where id=current_setting('traveless.permit_id')::uuid
    and status='rejected' and reviewed_by=auth.uid() and reviewed_at is not null) then raise exception 'FAIL review record'; end if;
  denied:=false;
  begin update public.boat_permits set status='approved';
  exception when insufficient_privilege then denied:=true; end;
  if not denied then raise exception 'FAIL unchecked admin update'; end if;
end $$;
reset role;
set local role anon;
do $$ declare denied boolean:=false; begin
  begin perform 1 from public.boat_permits;
  exception when insufficient_privilege then denied:=true; end;
  if not denied then raise exception 'FAIL anonymous read'; end if;
end $$;
reset role;
do $$ begin
  if not exists(select 1 from storage.buckets where id='boat-permits' and not public and file_size_limit=5242880
    and allowed_mime_types @> array['application/pdf','image/jpeg','image/png']) then raise exception 'FAIL private bucket'; end if;
end $$;
rollback;
select 'PASS permits: private bucket, owner/admin read, cross access denied, operator cannot review, immutable metadata, missing/expired approval denied, admin rejection recorded; fixtures rolled back' as result;
