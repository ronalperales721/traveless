-- Dedicated Cloud development project; no retained fixtures or emails.
begin;
select set_config('traveless.catalog_admin', gen_random_uuid()::text, true);
select set_config('traveless.catalog_tourist', gen_random_uuid()::text, true);
select set_config('traveless.catalog_operator', gen_random_uuid()::text, true);
select set_config('traveless.catalog_slug', 'test-' || gen_random_uuid()::text, true);
insert into auth.users (id, email) select id, id::text || '@example.invalid' from
  (values (current_setting('traveless.catalog_admin')::uuid),
          (current_setting('traveless.catalog_tourist')::uuid),
          (current_setting('traveless.catalog_operator')::uuid)) actors(id);
update public.profiles set role = 'administrator' where id = current_setting('traveless.catalog_admin')::uuid;
update public.profiles set role = 'operator' where id = current_setting('traveless.catalog_operator')::uuid;

select set_config('request.jwt.claims', json_build_object('sub', current_setting('traveless.catalog_admin'), 'role', 'authenticated')::text, true);
set local role authenticated;
insert into public.destinations values
  (current_setting('traveless.catalog_slug'), 'Prueba', 'Test', 'Cultura de prueba', 'Test culture', '/images/destinations/demo.svg', 'Prueba', 'Test', false);
do $$ begin
  if not exists (select 1 from public.destinations where slug = current_setting('traveless.catalog_slug')) then
    raise exception 'FAIL admin draft read'; end if;
end $$;
reset role;

-- Invoker helper exercises real table permissions under each caller role.
create function pg_temp.assert_catalog_reader() returns void language plpgsql as $$
declare affected int; denied boolean := false;
begin
  if exists (select 1 from public.destinations where slug = current_setting('traveless.catalog_slug')) then
    raise exception 'FAIL draft exposure'; end if;
  if (select count(*) from public.destinations where slug in ('demo-taquile','demo-amantani','demo-llachon')
      and name_es <> '' and name_en <> '' and description_es <> '' and description_en <> '') <> 3 then
    raise exception 'FAIL bilingual seed'; end if;
  begin
    insert into public.destinations values
      (current_setting('traveless.catalog_slug') || '-illegal', 'P', 'T', 'P', 'T', '/images/destinations/demo.svg', 'P', 'T', true);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'FAIL unauthorized insert'; end if;
  begin
    update public.destinations set published = true where slug = current_setting('traveless.catalog_slug');
    get diagnostics affected = row_count;
    if affected <> 0 then raise exception 'FAIL unauthorized publish'; end if;
    update public.destinations set name_es = 'Illegal' where slug = 'demo-taquile';
    get diagnostics affected = row_count;
    if affected <> 0 then raise exception 'FAIL unauthorized edit'; end if;
    delete from public.destinations where slug = 'demo-taquile';
    get diagnostics affected = row_count;
    if affected <> 0 then raise exception 'FAIL unauthorized delete'; end if;
  exception when insufficient_privilege then null; end;
end $$;
set local role anon;
select pg_temp.assert_catalog_reader();
reset role;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('traveless.catalog_tourist'), 'role', 'authenticated')::text, true);
set local role authenticated;
select pg_temp.assert_catalog_reader();
reset role;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('traveless.catalog_operator'), 'role', 'authenticated')::text, true);
set local role authenticated;
select pg_temp.assert_catalog_reader();
reset role;

select set_config('request.jwt.claims', json_build_object('sub', current_setting('traveless.catalog_admin'), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ declare affected int; begin
  update public.destinations set published = true, name_en = 'Updated' where slug = current_setting('traveless.catalog_slug');
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'FAIL admin update'; end if;
end $$;
reset role;
set local role anon;
do $$ begin
  if not exists (select 1 from public.destinations where slug = current_setting('traveless.catalog_slug') and name_en = 'Updated') then
    raise exception 'FAIL published read'; end if;
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('traveless.catalog_admin'), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ declare affected int; begin
  delete from public.destinations where slug = current_setting('traveless.catalog_slug');
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'FAIL admin delete'; end if;
end $$;
reset role;
rollback;
select 'PASS destinations: bilingual seed, private drafts, public published, admin writes only; fixtures rolled back' as result;
