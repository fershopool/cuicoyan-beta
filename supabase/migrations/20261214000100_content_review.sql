-- Eventos e historias pasan por revisión antes de verse en el sitio. Idempotente.
-- Depende de 20261126000000_stories.sql y 20261128000000_events.sql.
-- Los eventos e historias que ya existan quedan «en revisión» (nunca se revisaron):
-- apruébalos desde Mi cuenta después de aplicar esta migración.

-- 1) Columnas de revisión --------------------------------------------------------

alter table public.events add column if not exists status text not null default 'pending'
  check (status in ('pending', 'published', 'rejected'));
alter table public.events add column if not exists review_note text check (char_length(review_note) <= 500);
alter table public.events add column if not exists reviewed_at timestamptz;

alter table public.stories add column if not exists status text not null default 'pending'
  check (status in ('pending', 'published', 'rejected'));
alter table public.stories add column if not exists review_note text check (char_length(review_note) <= 500);
alter table public.stories add column if not exists reviewed_at timestamptz;

create index if not exists events_status_idx on public.events (status, starts_at);
create index if not exists stories_status_idx on public.stories (status, created_at);

-- 2) Solo una admin cambia el estado. Una historia aprobada se ve 24 horas desde la aprobación.

create or replace function public.content_review_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_trusted boolean := current_user in ('postgres', 'service_role', 'supabase_admin');
begin
  if tg_op = 'INSERT' then
    if not v_trusted then
      new.status := 'pending';
      new.review_note := null;
      new.reviewed_at := null;
    end if;
    return new;
  end if;
  if not v_trusted and not public.is_admin() then
    raise exception 'solo una admin revisa contenido' using errcode = '42501';
  end if;
  if new.status is distinct from old.status then
    new.reviewed_at := now();
    if tg_table_name = 'stories' and new.status = 'published' then
      new.expires_at := now() + interval '24 hours';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.content_review_guard() from public, anon, authenticated;

drop trigger if exists events_review_guard on public.events;
create trigger events_review_guard before insert or update on public.events
for each row execute function public.content_review_guard();

drop trigger if exists stories_review_guard on public.stories;
create trigger stories_review_guard before insert or update on public.stories
for each row execute function public.content_review_guard();

-- 3) Lectura: el público solo ve lo aprobado; el dueño y las admins ven todo lo suyo / todo.

grant update (status, review_note) on public.events to authenticated;
grant update (status, review_note) on public.stories to authenticated;

drop policy if exists events_select_anon on public.events;
create policy events_select_anon on public.events for select to anon
using (status = 'published' and (
  exists (select 1 from public.artist_profiles p where p.id = artist_id and p.status = 'published') or
  exists (select 1 from public.venue_profiles p where p.id = venue_id and p.status = 'published')));

drop policy if exists events_select_auth on public.events;
create policy events_select_auth on public.events for select to authenticated
using (owner_id = (select auth.uid()) or (select public.is_admin()) or (status = 'published' and (
  exists (select 1 from public.artist_profiles p where p.id = artist_id and p.status = 'published') or
  exists (select 1 from public.venue_profiles p where p.id = venue_id and p.status = 'published'))));

drop policy if exists events_update_admin on public.events;
create policy events_update_admin on public.events for update to authenticated
using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists stories_select_anon on public.stories;
create policy stories_select_anon on public.stories for select to anon
using (status = 'published' and expires_at > now() and (
  exists (select 1 from public.artist_profiles p where p.id = artist_id and p.status = 'published') or
  exists (select 1 from public.venue_profiles p where p.id = venue_id and p.status = 'published')));

drop policy if exists stories_select_auth on public.stories;
create policy stories_select_auth on public.stories for select to authenticated
using (owner_id = (select auth.uid()) or (select public.is_admin()) or (status = 'published' and expires_at > now() and (
  exists (select 1 from public.artist_profiles p where p.id = artist_id and p.status = 'published') or
  exists (select 1 from public.venue_profiles p where p.id = venue_id and p.status = 'published'))));

drop policy if exists stories_update_admin on public.stories;
create policy stories_update_admin on public.stories for update to authenticated
using ((select public.is_admin())) with check ((select public.is_admin()));
