-- Run only through the project's SQL Editor as postgres, never through a public API.
-- Replace the UUID with the intended owner's already-confirmed test account.
begin;
do $$
declare owner_id uuid := '00000000-0000-0000-0000-000000000000';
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
commit;
