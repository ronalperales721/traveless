begin;
create table public.destinations (
  slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 80),
  name_es text not null check (length(trim(name_es)) between 1 and 120),
  name_en text not null check (length(trim(name_en)) between 1 and 120),
  description_es text not null check (length(trim(description_es)) between 1 and 5000),
  description_en text not null check (length(trim(description_en)) between 1 and 5000),
  image_path text not null check (image_path ~ '^/images/destinations/[a-z0-9-]+[.]svg$'),
  image_alt_es text not null check (length(trim(image_alt_es)) between 1 and 300),
  image_alt_en text not null check (length(trim(image_alt_en)) between 1 and 300),
  published boolean not null default false
);
alter table public.destinations enable row level security;
revoke all on public.destinations from anon, authenticated;
grant select on public.destinations to anon, authenticated;
grant insert, update, delete on public.destinations to authenticated;
create policy destinations_published on public.destinations for select
  to anon, authenticated using (published);
-- Profiles already expose only the caller's row; roles come from the database.
create policy destinations_admin on public.destinations for all to authenticated
  using (exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'administrator'))
  with check (exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'administrator'));
commit;
