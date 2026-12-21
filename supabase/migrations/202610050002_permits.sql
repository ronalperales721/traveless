begin;
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('boat-permits','boat-permits',false,5242880,array['application/pdf','image/jpeg','image/png']);
create table public.boat_permits (
  id uuid primary key,
  boat_id uuid not null references public.boats(id),
  owner_id uuid not null references public.profiles(id),
  expires_on date not null check (expires_on between date '1900-01-01' and date '9999-12-31'),
  mime_type text not null check (mime_type in ('application/pdf','image/jpeg','image/png')),
  byte_size integer not null check (byte_size between 1 and 5242880),
  object_path text generated always as (owner_id::text || '/' || id::text) stored unique,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check ((status='pending' and reviewed_by is null and reviewed_at is null) or
         (status<>'pending' and reviewed_by is not null and reviewed_at is not null))
);
create index boat_permits_boat_idx on public.boat_permits(boat_id);
alter table public.boat_permits enable row level security;
revoke all on public.boat_permits from anon,authenticated;
grant select on public.boat_permits to authenticated;
grant insert (id,boat_id,owner_id,expires_on,mime_type,byte_size) on public.boat_permits to authenticated;
create policy permits_read on public.boat_permits for select to authenticated using (
  exists (select 1 from public.profiles where id=(select auth.uid()) and
    (role='administrator' or (role='operator' and boat_permits.owner_id=id)))
);
create policy permits_insert on public.boat_permits for insert to authenticated with check (
  owner_id=(select auth.uid()) and exists (select 1 from public.boats where id=boat_id and owner_id=(select auth.uid()))
);
create policy permits_storage_read on storage.objects for select to authenticated using (
  bucket_id='boat-permits' and exists (select 1 from public.boat_permits where object_path=name)
);
create policy permits_storage_insert on storage.objects for insert to authenticated with check (
  bucket_id='boat-permits' and exists (select 1 from public.boat_permits
    where object_path=name and owner_id=(select auth.uid()) and status='pending'
    and exists (select 1 from public.profiles where id=(select auth.uid()) and role='operator'))
);
-- No UPDATE/DELETE Storage policy: reviewed bytes cannot be replaced or removed.
create function public.review_boat_permit(permit_id uuid, decision text)
returns void language plpgsql security definer set search_path='' as $$
declare permit public.boat_permits;
begin
  if (select role from public.profiles where id=auth.uid()) is distinct from 'administrator' then
    raise exception 'Administrator required' using errcode='42501'; end if;
  if decision is null or decision not in ('approved','rejected') then
    raise exception 'Invalid decision' using errcode='22023'; end if;
  select * into permit from public.boat_permits where id=permit_id for update;
  if not found then raise exception 'Permit not found' using errcode='P0002'; end if;
  if decision='approved' then
    if permit.expires_on < current_date then raise exception 'Expired permit' using errcode='22023'; end if;
    if not exists (select 1 from storage.objects where bucket_id='boat-permits' and name=permit.object_path
      and metadata->>'mimetype'=permit.mime_type and (metadata->>'size')::bigint=permit.byte_size) then
      raise exception 'Missing or inconsistent document' using errcode='22023'; end if;
  end if;
  update public.boat_permits set status=decision,reviewed_by=auth.uid(),reviewed_at=now() where id=permit_id;
end $$;
revoke all on function public.review_boat_permit(uuid,text) from public,anon;
grant execute on function public.review_boat_permit(uuid,text) to authenticated;
commit;
