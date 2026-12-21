-- Dedicated Cloud development project only. All synthetic users are rolled back.
begin;
select set_config('traveless.admin', gen_random_uuid()::text, true);
select set_config('traveless.tourist', gen_random_uuid()::text, true);
select set_config('traveless.operator', gen_random_uuid()::text, true);
insert into auth.users (id, email) select id, id::text || '@example.invalid' from
  (values (current_setting('traveless.admin')::uuid),
          (current_setting('traveless.tourist')::uuid),
          (current_setting('traveless.operator')::uuid)) as actors(id);
update public.profiles set role = 'administrator' where id = current_setting('traveless.admin')::uuid;
update public.profiles set role = 'operator' where id = current_setting('traveless.operator')::uuid;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('traveless.tourist'), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ declare denied boolean := false; begin
  begin perform public.set_profile_role(current_setting('traveless.tourist')::uuid, 'administrator');
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL tourist elevation'; end if;
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('traveless.operator'), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ declare denied boolean := false; begin
  if (select count(*) from public.profiles) <> 1 then raise exception 'FAIL operator isolation'; end if;
  begin perform public.set_profile_role(current_setting('traveless.tourist')::uuid, 'administrator');
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL operator elevation'; end if;
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('traveless.admin'), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ declare denied boolean := false; begin
  -- The dedicated project has no permanent admin during the initial verification.
  begin perform public.set_profile_role(current_setting('traveless.admin')::uuid, null);
  exception when invalid_parameter_value then denied := true; end;
  if not denied then raise exception 'FAIL null role'; end if;
end $$;
select public.set_profile_role(current_setting('traveless.tourist')::uuid, 'operator');
select public.set_profile_role(current_setting('traveless.operator')::uuid, 'administrator');
select public.set_profile_role(current_setting('traveless.operator')::uuid, 'tourist');
do $$ declare denied boolean := false; begin
  begin perform public.set_profile_role(current_setting('traveless.tourist')::uuid, 'invalid');
  exception when invalid_parameter_value then denied := true; end;
  if not denied then raise exception 'FAIL invalid role accepted'; end if;
end $$;
reset role;
do $$ begin
  if (select role from public.profiles where id = current_setting('traveless.tourist')::uuid) <> 'operator'
    or (select role from public.profiles where id = current_setting('traveless.operator')::uuid) <> 'tourist'
  then raise exception 'FAIL administrator assignments'; end if;
end $$;
-- A previously elevated user must lose permission immediately, even with the same JWT.
select set_config('request.jwt.claims', json_build_object('sub', current_setting('traveless.operator'), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ declare denied boolean := false; begin
  begin perform public.set_profile_role(current_setting('traveless.tourist')::uuid, 'administrator');
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL revoked administrator'; end if;
end $$;
reset role;
rollback;
select 'PASS roles: tourist/operator denied, admin allowed, invalid role denied, revocation enforced; fixtures rolled back' as result;
