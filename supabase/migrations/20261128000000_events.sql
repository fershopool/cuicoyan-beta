-- Eventos publicados por perfiles ya aprobados (artistas y foros). Idempotente.
-- Depende de 20261124000000_profiles_review.sql. La imagen (opcional) vive en el bucket profile-media.

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  artist_id uuid references public.artist_profiles (id) on delete cascade,
  venue_id uuid references public.venue_profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 3 and 160),
  starts_at timestamptz not null,
  description text not null default '' check (char_length(description) <= 2000),
  place text not null default '' check (char_length(place) <= 160),
  price text not null default '' check (char_length(price) <= 60),
  category text not null default '' check (char_length(category) <= 40),
  image_path text,
  created_at timestamptz not null default now(),
  check (num_nonnulls(artist_id, venue_id) = 1),
  check (image_path is null or (starts_with(image_path, owner_id::text || '/') and position('..' in image_path) = 0))
);

create index if not exists events_starts_idx on public.events (starts_at);
create index if not exists events_owner_idx on public.events (owner_id, created_at);

-- Máximo 20 eventos nuevos por cuenta en 24 horas.
create or replace function public.event_limit_per_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('events:' || new.owner_id::text, 0));
  if (select count(*) from public.events e where e.owner_id = new.owner_id and e.created_at > now() - interval '24 hours') >= 20 then
    raise exception 'máximo 20 eventos al día' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function public.event_limit_per_owner() from public, anon, authenticated;
drop trigger if exists events_limit on public.events;
create trigger events_limit before insert on public.events
for each row execute function public.event_limit_per_owner();

revoke all on public.events from anon, authenticated;
grant select (id, artist_id, venue_id, title, starts_at, description, place, price, category, image_path, created_at) on public.events to anon;
grant select, delete on public.events to authenticated;
grant insert (artist_id, venue_id, title, starts_at, description, place, price, category, image_path) on public.events to authenticated;
alter table public.events enable row level security;

drop policy if exists events_select_anon on public.events;
create policy events_select_anon on public.events for select to anon
using (
  exists (select 1 from public.artist_profiles p where p.id = artist_id and p.status = 'published') or
  exists (select 1 from public.venue_profiles p where p.id = venue_id and p.status = 'published'));

drop policy if exists events_select_auth on public.events;
create policy events_select_auth on public.events for select to authenticated
using (owner_id = (select auth.uid()) or (select public.is_admin()) or
  exists (select 1 from public.artist_profiles p where p.id = artist_id and p.status = 'published') or
  exists (select 1 from public.venue_profiles p where p.id = venue_id and p.status = 'published'));

drop policy if exists events_insert_own on public.events;
create policy events_insert_own on public.events for insert to authenticated
with check (owner_id = (select auth.uid()) and (
  exists (select 1 from public.artist_profiles p where p.id = artist_id and p.owner_id = (select auth.uid()) and p.status = 'published') or
  exists (select 1 from public.venue_profiles p where p.id = venue_id and p.owner_id = (select auth.uid()) and p.status = 'published')));

drop policy if exists events_delete_own on public.events;
create policy events_delete_own on public.events for delete to authenticated
using (owner_id = (select auth.uid()) or (select public.is_admin()));
