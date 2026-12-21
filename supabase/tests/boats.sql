-- Development Cloud only; all fixtures are rolled back.
begin;
select set_config('traveless.boat_a', gen_random_uuid()::text, true);
select set_config('traveless.boat_b', gen_random_uuid()::text, true);
select set_config('traveless.boat_tourist', gen_random_uuid()::text, true);
insert into auth.users (id,email) select id,id::text || '@example.invalid' from
  (values (current_setting('traveless.boat_a')::uuid), (current_setting('traveless.boat_b')::uuid),
          (current_setting('traveless.boat_tourist')::uuid)) actors(id);
update public.profiles set role = 'operator' where id in
  (current_setting('traveless.boat_a')::uuid,current_setting('traveless.boat_b')::uuid);
select set_config('request.jwt.claims', json_build_object('sub',current_setting('traveless.boat_a'),'role','authenticated')::text,true);
set local role authenticated;
insert into public.boats (owner_id,name,capacity,kind,life_jackets,oxygen,radio)
values (auth.uid(),'Test A',12,'normal',12,true,true);
do $$ declare denied boolean := false; begin
  begin
    insert into public.boats (owner_id,name,capacity,kind,life_jackets,oxygen,radio)
    values (auth.uid(),'Invalid capacity',0,'normal',0,false,false);
  exception when check_violation then denied := true; end;
  if not denied then raise exception 'FAIL capacity zero'; end if;
  denied := false;
  begin
    insert into public.boats (owner_id,name,capacity,kind,life_jackets,oxygen,radio)
    values (current_setting('traveless.boat_b')::uuid,'Other owner',12,'fast',12,true,true);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL forged owner'; end if;
  denied := false;
  begin update public.boats set owner_id = current_setting('traveless.boat_b')::uuid;
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL owner transfer'; end if;
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub',current_setting('traveless.boat_b'),'role','authenticated')::text,true);
set local role authenticated;
insert into public.boats (owner_id,name,capacity,kind,life_jackets,oxygen,radio)
values (auth.uid(),'Test B',8,'fast',8,false,true);
do $$ declare affected int; begin
  if (select count(*) from public.boats) <> 1 or not exists (select 1 from public.boats where kind='fast') then
    raise exception 'FAIL B isolation/type'; end if;
  update public.boats set capacity=99 where owner_id=current_setting('traveless.boat_a')::uuid;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'FAIL cross edit'; end if;
  update public.boats set capacity=9 where owner_id=auth.uid();
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'FAIL own edit'; end if;
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub',current_setting('traveless.boat_a'),'role','authenticated')::text,true);
set local role authenticated;
do $$ begin
  if (select count(*) from public.boats) <> 1 or not exists (select 1 from public.boats where kind='normal' and capacity=12) then
    raise exception 'FAIL A isolation/type'; end if;
end $$;
reset role;
-- Demotion takes effect immediately even with the existing session claims.
update public.profiles set role='tourist' where id=current_setting('traveless.boat_a')::uuid;
set local role authenticated;
do $$ declare denied boolean := false; begin
  if exists (select 1 from public.boats) then raise exception 'FAIL revoked operator'; end if;
  begin
    insert into public.boats (owner_id,name,capacity,kind,life_jackets,oxygen,radio)
    values (auth.uid(),'Tourist',12,'normal',12,false,false);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL tourist create'; end if;
end $$;
reset role;
set local role anon;
do $$ declare denied boolean := false; begin
  begin perform 1 from public.boats;
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL anonymous read'; end if;
end $$;
reset role;
rollback;
select 'PASS boats: own create/read/update, cross access denied, capacity checked, owner immutable, tourist/anonymous denied, revoked operator denied; fixtures rolled back' as result;
