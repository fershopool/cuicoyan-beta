-- Historias de 24 horas de perfiles publicados (artistas y foros). Idempotente.
-- Depende de 20261124000000_profiles_review.sql. La imagen vive en el bucket profile-media.
-- ponytail: las filas y archivos vencidos se quedan guardados; limpiar con un cron cuando pesen.

create table if not exists public.stories (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  artist_id uuid references public.artist_profiles (id) on delete cascade,
  venue_id uuid references public.venue_profiles (id) on delete cascade,
  image_path text not null,
  caption text not null default '' check (char_length(caption) <= 200),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  check (num_nonnulls(artist_id, venue_id) = 1),
  check (starts_with(image_path, owner_id::text || '/') and position('..' in image_path) = 0)
);

create index if not exists stories_expires_idx on public.stories (expires_at);
create index if not exists stories_owner_idx on public.stories (owner_id, created_at);

-- Máximo 10 historias por cuenta en 24 horas.
create or replace function public.story_limit_per_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('stories:' || new.owner_id::text, 0));
  if (select count(*) from public.stories s where s.owner_id = new.owner_id and s.created_at > now() - interval '24 hours') >= 10 then
    raise exception 'máximo 10 historias al día' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function public.story_limit_per_owner() from public, anon, authenticated;
drop trigger if exists stories_limit on public.stories;
create trigger stories_limit before insert on public.stories
for each row execute function public.story_limit_per_owner();

-- Fechas y dueño los pone la base: no se pueden escribir desde la API.
revoke all on public.stories from anon, authenticated;
grant select (id, artist_id, venue_id, image_path, caption, created_at, expires_at) on public.stories to anon;
grant select, delete on public.stories to authenticated;
grant insert (artist_id, venue_id, image_path, caption) on public.stories to authenticated;
alter table public.stories enable row level security;

drop policy if exists stories_select_anon on public.stories;
create policy stories_select_anon on public.stories for select to anon
using (expires_at > now() and (
  exists (select 1 from public.artist_profiles p where p.id = artist_id and p.status = 'published') or
  exists (select 1 from public.venue_profiles p where p.id = venue_id and p.status = 'published')));

drop policy if exists stories_select_auth on public.stories;
create policy stories_select_auth on public.stories for select to authenticated
using (owner_id = (select auth.uid()) or (select public.is_admin()) or (expires_at > now() and (
  exists (select 1 from public.artist_profiles p where p.id = artist_id and p.status = 'published') or
  exists (select 1 from public.venue_profiles p where p.id = venue_id and p.status = 'published'))));

drop policy if exists stories_insert_own on public.stories;
create policy stories_insert_own on public.stories for insert to authenticated
with check (owner_id = (select auth.uid()) and (
  exists (select 1 from public.artist_profiles p where p.id = artist_id and p.owner_id = (select auth.uid()) and p.status = 'published') or
  exists (select 1 from public.venue_profiles p where p.id = venue_id and p.owner_id = (select auth.uid()) and p.status = 'published')));

drop policy if exists stories_delete_own on public.stories;
create policy stories_delete_own on public.stories for delete to authenticated
using (owner_id = (select auth.uid()) or (select public.is_admin()));
