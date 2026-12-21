-- Run before assigning the first permanent administrator, in Cloud development.
begin;
select set_config('traveless.bootstrap_test', gen_random_uuid()::text, true);
insert into auth.users (id, email, email_confirmed_at)
values (current_setting('traveless.bootstrap_test')::uuid, current_setting('traveless.bootstrap_test') || '@example.invalid', now());
-- Same bootstrap block, targeting the disposable confirmed fixture.
do $$
declare owner_id uuid := current_setting('traveless.bootstrap_test')::uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(72610403);
  if exists (select 1 from public.profiles where role = 'administrator') then
    raise exception 'An administrator already exists; use the authenticated role operation';
  end if;
  if not exists (select 1 from auth.users where id = owner_id and email_confirmed_at is not null) then
    raise exception 'Select a confirmed account first';
  end if;
  update public.profiles set role = 'administrator' where id = owner_id;
  if not found then raise exception 'Profile missing'; end if;
end $$;
do $$ begin
  if (select role from public.profiles where id = current_setting('traveless.bootstrap_test')::uuid) <> 'administrator' then
    raise exception 'Run the bootstrap block inside this transaction first';
  end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('traveless.bootstrap_test'), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ declare denied boolean := false; begin
  begin perform public.set_profile_role(current_setting('traveless.bootstrap_test')::uuid, 'tourist');
  exception when invalid_parameter_value then denied := true; end;
  if not denied then raise exception 'FAIL last administrator removed'; end if;
  denied := false;
  begin update public.profiles set role = 'tourist' where id = current_setting('traveless.bootstrap_test')::uuid;
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL direct admin table write'; end if;
end $$;
reset role;
set local role anon;
do $$ declare denied boolean := false; begin
  begin perform public.set_profile_role(current_setting('traveless.bootstrap_test')::uuid, 'administrator');
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL anonymous RPC'; end if;
end $$;
reset role;
rollback;
select 'PASS bootstrap, last-admin guard, no direct writes, anonymous RPC denied; fixtures rolled back' as result;
