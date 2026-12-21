begin;
create function public.set_profile_role(target_id uuid, new_role text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- ponytail: role changes are rare; one transaction lock serializes grants and revocations.
  -- Replace with ordered row locks only if administrative throughput requires it.
  perform pg_catalog.pg_advisory_xact_lock(72610403);
  if (select role from public.profiles where id = auth.uid()) is distinct from 'administrator' then
    raise exception 'Administrator required' using errcode = '42501';
  end if;
  if target_id is null or new_role is null or new_role not in ('tourist', 'operator', 'administrator') then
    raise exception 'Invalid role assignment' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = target_id) then
    raise exception 'Profile not found' using errcode = 'P0002';
  end if;
  if new_role <> 'administrator'
     and (select role from public.profiles where id = target_id) = 'administrator'
     and (select count(*) from public.profiles where role = 'administrator') = 1 then
    raise exception 'Cannot remove the last administrator' using errcode = '22023';
  end if;
  update public.profiles set role = new_role where id = target_id;
end;
$$;
revoke all on function public.set_profile_role(uuid, text) from public, anon;
grant execute on function public.set_profile_role(uuid, text) to authenticated;
-- Table writes stay revoked: even administrators must use the checked function.
commit;
