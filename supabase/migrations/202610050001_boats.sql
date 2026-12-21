begin;
create table public.boats (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id),
  name text not null check (length(trim(name)) between 1 and 120),
  capacity integer not null check (capacity > 0),
  kind text not null check (kind in ('normal', 'fast')),
  life_jackets integer not null check (life_jackets >= 0),
  oxygen boolean not null,
  radio boolean not null
);
create index boats_owner_id_idx on public.boats(owner_id);
alter table public.boats enable row level security;
revoke all on public.boats from anon, authenticated;
grant select on public.boats to authenticated;
grant insert (owner_id, name, capacity, kind, life_jackets, oxygen, radio) on public.boats to authenticated;
-- Owner and identity are immutable through the application, including direct REST calls.
grant update (name, capacity, kind, life_jackets, oxygen, radio) on public.boats to authenticated;
create policy boats_operator on public.boats for all to authenticated
  using (owner_id = (select auth.uid()) and exists (
    select 1 from public.profiles where id = (select auth.uid()) and role = 'operator'))
  with check (owner_id = (select auth.uid()) and exists (
    select 1 from public.profiles where id = (select auth.uid()) and role = 'operator'));
commit;
