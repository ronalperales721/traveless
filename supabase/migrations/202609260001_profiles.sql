-- Apply once to the dedicated Supabase Cloud development project before signup.
begin;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'tourist' check (role in ('tourist', 'operator', 'administrator')),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
revoke all on public.profiles from public, anon, authenticated;
grant select on public.profiles to authenticated;
create policy profiles_read_own on public.profiles for select to authenticated
  using ((select auth.uid()) = id);

create function public.create_tourist_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- User-editable metadata is deliberately ignored.
  insert into public.profiles (id, role) values (new.id, 'tourist');
  return new;
end;
$$;
revoke all on function public.create_tourist_profile() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.create_tourist_profile();

-- Include any test accounts created before this migration.
insert into public.profiles (id, role) select id, 'tourist' from auth.users;
commit;
