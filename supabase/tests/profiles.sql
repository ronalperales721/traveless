-- Run in the dedicated Cloud development project's SQL Editor, after the migration.
-- Synthetic Auth rows exist only inside this transaction; no emails are sent.
begin;
select set_config('traveless.test_a', gen_random_uuid()::text, true);
select set_config('traveless.test_b', gen_random_uuid()::text, true);
insert into auth.users (id, email, raw_user_meta_data) values
  (current_setting('traveless.test_a')::uuid, current_setting('traveless.test_a') || '@example.invalid', '{"role":"administrator"}'),
  (current_setting('traveless.test_b')::uuid, current_setting('traveless.test_b') || '@example.invalid', '{"role":"operator"}');

do $$ begin
  if (select count(*) from public.profiles where id in (
    current_setting('traveless.test_a')::uuid, current_setting('traveless.test_b')::uuid
  ) and role = 'tourist') <> 2 then
    raise exception 'FAIL: signup metadata escalated privileges or profiles were not created';
  end if;
end $$;

select set_config('request.jwt.claims', json_build_object('sub', current_setting('traveless.test_a'), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare denied boolean := false;
begin
  if (select count(*) from public.profiles) <> 1 or
     not exists (select 1 from public.profiles where id = current_setting('traveless.test_a')::uuid) then
    raise exception 'FAIL: own profile missing or another profile exposed';
  end if;
  begin
    update public.profiles set role = 'administrator' where id = current_setting('traveless.test_a')::uuid;
  exception when insufficient_privilege then denied := true;
  end;
  if not denied then raise exception 'FAIL: tourist can update profiles'; end if;
end $$;
reset role;

set local role anon;
do $$
declare denied boolean := false;
begin
  begin
    perform 1 from public.profiles;
  exception when insufficient_privilege then denied := true;
  end;
  if not denied then raise exception 'FAIL: anonymous profile access'; end if;
end $$;
reset role;
rollback;
select 'PASS profiles: metadata ignored, own read only, writes denied, anonymous denied; fixtures rolled back' as result;
-- Success: no exception, followed by ROLLBACK. No test rows are retained.
